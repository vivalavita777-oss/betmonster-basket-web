"""Local Windows PER100 only: detached services, readiness checks and owned PIDs.

Never starts writers, schedulers, Redis or the old Basket Monster stack.
Secrets are inherited in the backend environment, never persisted in logs/state.
"""
from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT.parent / "per100-website-phase1"
LOGS = ROOT / "logs" / "per100"
STATE = LOGS / "state.json"
API = "http://127.0.0.1:8001"
WEB = "http://127.0.0.1:3100"
SECRETS: list[str] = []


def log(message: str) -> None:
    for secret in SECRETS:
        message = message.replace(secret, "[REDACTED]")
    line = f"[{datetime.now().astimezone().isoformat(timespec='seconds')}] {message}"
    print(line, flush=True)
    with (LOGS / "startup.log").open("a", encoding="utf-8") as handle:
        handle.write(line + "\n")


def process_stamp(pid: int) -> str | None:
    """Creation FILETIME + active process check; PID reuse cannot match state."""
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.GetProcessTimes.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
    kernel.GetExitCodeProcess.argtypes = [wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD)]
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        return None
    try:
        created, exited, cpu_kernel, cpu_user = (wintypes.FILETIME() for _ in range(4))
        code = wintypes.DWORD()
        if not kernel.GetExitCodeProcess(handle, ctypes.byref(code)) or code.value != 259:
            return None
        if not kernel.GetProcessTimes(handle, ctypes.byref(created), ctypes.byref(exited),
                                      ctypes.byref(cpu_kernel), ctypes.byref(cpu_user)):
            return None
        return str((created.dwHighDateTime << 32) | created.dwLowDateTime)
    finally:
        kernel.CloseHandle(handle)


def alive(record: dict) -> bool:
    stamp = record.get("created")
    return bool(stamp) and process_stamp(int(record["pid"])) == stamp


def read_state() -> dict:
    if not STATE.exists():
        return {"root": str(ROOT), "processes": {}}
    state = json.loads(STATE.read_text(encoding="utf-8"))
    if state.get("root") != str(ROOT):
        raise RuntimeError("State belongs to another checkout; no processes will be stopped")
    if not isinstance(state.get("processes"), dict):
        raise RuntimeError("Invalid process state; inspect logs/per100/state.json")
    return state


def save_state(state: dict) -> None:
    temporary = STATE.with_suffix(".tmp")
    temporary.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    temporary.replace(STATE)


def port_open(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.5):
            return True
    except OSError:
        return False


def launch(name: str, command: list[str], cwd: Path, env: dict, state: dict) -> None:
    log(f"Starting {name}; cwd={cwd}; command={subprocess.list2cmdline(command)}")
    with (LOGS / f"{name}.stdout.log").open("ab") as out, (LOGS / f"{name}.stderr.log").open("ab") as err:
        marker = f"\n--- {name} start {datetime.now().isoformat(timespec='seconds')} ---\n".encode()
        out.write(marker)
        err.write(marker)
        out.flush()
        err.flush()
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = 0
        child = subprocess.Popen(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
            stdout=out, stderr=err, startupinfo=startup, close_fds=True,
            creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
    stamp = process_stamp(child.pid)
    if stamp is None:
        raise RuntimeError(f"{name} exited immediately; see {name}.stderr.log")
    state["processes"][name] = {"pid": child.pid, "created": stamp, "command": command}
    save_state(state)
    log(f"{name} PID={child.pid}; logs={LOGS / (name + '.*.log')}")


def wait_port(port: int, name: str, state: dict) -> None:
    deadline = time.monotonic() + 20
    while time.monotonic() < deadline:
        if not alive(state["processes"][name]):
            raise RuntimeError(f"{name} exited; see {name}.stderr.log")
        if port_open(port):
            return
        time.sleep(0.5)
    raise RuntimeError(f"{name} did not open port {port}; see {name}.stderr.log")


def http(url: str, timeout: float = 8) -> bytes:
    started = time.monotonic()
    with urlopen(url, timeout=timeout) as response:
        if response.status != 200:
            raise RuntimeError(f"HTTP {response.status}: {url}")
        body = response.read()
    log(f"HTTP 200 {url} ({time.monotonic() - started:.2f}s)")
    return body


def wait_http(url: str, name: str, state: dict, seconds: int = 120) -> bytes:
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if not alive(state["processes"][name]):
            raise RuntimeError(f"{name} exited; see {name}.stderr.log")
        try:
            return http(url)
        except HTTPError:
            # An actual 5xx must be visible, not hidden by startup retries.
            raise
        except (URLError, TimeoutError, OSError):
            time.sleep(1)
    raise RuntimeError(f"Readiness timeout: {url}; see {name}.stdout.log / {name}.stderr.log")


def credentials() -> dict:
    env = os.environ.copy()
    env.update(PER100_DB_HOST="127.0.0.1", PER100_DB_PORT="5434")
    password = env.get("PER100_DB_PASSWORD", "")
    if env.get("PER100_DB_PASSWORD_FILE"):
        password = Path(env["PER100_DB_PASSWORD_FILE"]).read_text().strip()
    if not password:
        log("Reading existing read-only credentials through SSH (secret output suppressed)")
        result = subprocess.run(["ssh", "-o", "ClearAllForwardings=yes", "-o", "ConnectTimeout=10",
            "per100-vps", "cat /root/per100-adminer-ro.credentials"],
            capture_output=True, text=True, timeout=25)
        if result.returncode:
            raise RuntimeError(f"SSH credential read failed (exit {result.returncode}); check ssh per100-vps")
        values = dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)
        password = values.get("password", "").strip()
        env["PER100_DB_USER"] = values.get("username", values.get("user", "per100_adminer_ro")).strip()
    if not password:
        raise RuntimeError("No read-only DB password available")
    SECRETS.append(password)
    env["PER100_DB_PASSWORD"] = password
    env.setdefault("PER100_DB_USER", "per100_adminer_ro")
    env.pop("PER100_DB_PASSWORD_FILE", None)
    return env


def check_database(env: dict) -> None:
    import psycopg2
    conn = psycopg2.connect(host="127.0.0.1", port=5434, dbname="per100_data",
        user=env["PER100_DB_USER"], password=env["PER100_DB_PASSWORD"], connect_timeout=5,
        application_name="per100_local_launcher", options="-c default_transaction_read_only=on -c statement_timeout=5000")
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT current_database(), current_user, current_setting('transaction_read_only'), "
                "rolsuper, has_table_privilege(current_user, 'public.euro_basket_games', 'INSERT,UPDATE,DELETE') "
                "FROM pg_roles WHERE rolname=current_user")
            database, role, readonly, superuser, writes = cursor.fetchone()
        if database != "per100_data" or readonly != "on" or superuser or writes:
            raise RuntimeError("Read-only per100_data identity check failed")
        log(f"DB OK: database={database}; role={role}; transaction_read_only={readonly}; writes={writes}")
    finally:
        conn.close()


def check_services(state: dict) -> None:
    for name in ("backend", "frontend"):
        if name not in state["processes"] or not alive(state["processes"][name]):
            raise RuntimeError(f"Managed {name} is not running; run START_PER100.cmd")
    leagues = json.loads(http(API + "/api/v2/leagues"))
    proxy = json.loads(http(WEB + "/api/backend/api/v2/leagues", timeout=20))
    ids = lambda data: {(row["league_id"], row["slug"]) for row in data["leagues"]}
    if not ids(leagues) or ids(leagues) != ids(proxy):
        raise RuntimeError("Frontend API proxy league identity mismatch")
    http(WEB + "/schedule", timeout=30)
    log("READY: " + WEB + "/schedule; API=" + API + "; leagues=" + str(sorted(ids(leagues))))


def stop(state: dict) -> None:
    failures = []
    for name in ("frontend", "backend", "tunnel"):
        record = state["processes"].get(name)
        if record is None:
            continue
        if alive(record):
            log(f"Stopping owned {name} process tree PID={record['pid']}")
            result = subprocess.run(["taskkill", "/PID", str(record["pid"]), "/T", "/F"],
                capture_output=True, text=True, timeout=20)
            deadline = time.monotonic() + 10
            while alive(record) and time.monotonic() < deadline:
                time.sleep(0.2)
            if alive(record):
                failures.append(name)
                log(f"ERROR: {name} still running; taskkill exit={result.returncode}")
                continue
        else:
            log(f"{name}: saved process no longer running (no other PID touched)")
        del state["processes"][name]
        save_state(state)
    if failures:
        raise RuntimeError("Could not stop: " + ", ".join(failures))
    log("STOPPED: managed PER100 services only; reused external SSH tunnel is preserved")


def start(state: dict) -> None:
    processes = state["processes"]
    if all(name in processes and alive(processes[name]) for name in ("backend", "frontend")):
        log("PER100 is already running; verifying readiness (no duplicate processes)")
        check_services(state)
        return
    if processes:
        log("Cleaning previous partial/stale managed run")
        stop(state)
    for port in (8001, 3100):
        if port_open(port):
            raise RuntimeError(f"Port {port} is already occupied by an unmanaged process. "
                "No process was killed. Stop that local preview first, then run START again.")
    if not (BACKEND / "basket_public_api" / "app" / "main.py").is_file():
        raise RuntimeError(f"Backend source not found: {BACKEND}")
    if not (ROOT / "node_modules" / "next" / "dist" / "bin" / "next").is_file():
        raise RuntimeError("Next.js dependencies not found; install this project's dependencies first")
    bundled = Path.home() / ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node.exe"
    node = shutil.which("node") or (str(bundled) if bundled.is_file() else None)
    if not node:
        raise RuntimeError("Node.js not found in PATH or existing Codex runtime")
    import uvicorn  # noqa: F401 - fail before starting any services if runtime is incomplete
    import psycopg2  # noqa: F401
    try:
        env = credentials()
        if port_open(5434):
            log("Reusing existing port 5434 tunnel; STOP will not stop its owner")
        else:
            launch("tunnel", ["ssh", "-N", "-C", "-o", "ConnectTimeout=10", "-o",
                "ExitOnForwardFailure=yes", "per100-vps"], ROOT, os.environ.copy(), state)
            wait_port(5434, "tunnel", state)
        check_database(env)
        launch("backend", [sys.executable, "-m", "uvicorn", "app.main:app", "--app-dir",
            "basket_public_api", "--host", "127.0.0.1", "--port", "8001"], BACKEND, env, state)
        wait_http(API + "/openapi.json", "backend", state, seconds=30)
        http(API + "/api/v2/leagues")
        web_env = os.environ.copy()
        web_env.pop("PER100_DB_PASSWORD", None)
        web_env.pop("PER100_DB_PASSWORD_FILE", None)
        web_env["BASKET_API_INTERNAL_URL"] = API
        # Separate dev output from production builds; never delete .next or user reports.
        web_env["NEXT_DIST_DIR"] = ".next-dev"
        launch("frontend", [node, "node_modules/next/dist/bin/next", "dev", "-H",
            "127.0.0.1", "-p", "3100"], ROOT, web_env, state)
        wait_http(WEB + "/schedule", "frontend", state, seconds=180)
        check_services(state)
    except BaseException:
        log("START FAILED: rolling back only processes started by this launcher")
        stop(state)
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("start", "stop", "status"))
    args = parser.parse_args()
    if os.name != "nt":
        parser.error("This launcher is for local Windows only")
    LOGS.mkdir(parents=True, exist_ok=True)
    # A file lock serializes START/STOP, including concurrent double-clicks.
    import msvcrt
    with (LOGS / "launcher.lock").open("a+b") as lock:
        if lock.tell() == 0:
            lock.write(b"0")
            lock.flush()
        lock.seek(0)
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            print("Another PER100 START/STOP/STATUS is in progress. See logs/per100/startup.log.")
            return 1
        try:
            log(f"=== {args.action.upper()} PER100 LOCAL ===")
            log(f"Frontend={ROOT}; backend={BACKEND}; logs={LOGS}")
            state = read_state()
            if args.action == "start":
                start(state)
            elif args.action == "stop":
                stop(state)
            else:
                for name, record in state["processes"].items():
                    log(f"{name}: PID={record['pid']}; running={alive(record)}")
                check_services(state)
            return 0
        except Exception as exc:
            log(f"ERROR [{type(exc).__name__}]: {exc}")
            log(f"See {LOGS / 'startup.log'} and component *.stderr.log / *.stdout.log")
            return 1
        finally:
            lock.seek(0)
            msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)


if __name__ == "__main__":
    raise SystemExit(main())
