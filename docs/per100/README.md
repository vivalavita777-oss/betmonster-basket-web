# PER100 first vertical

Current universal Game implementation and source/AS-OF contract:
[Stage 3 Match Center](MATCH_CENTER_STAGE3.md). Local acceptance uses PER100
8001/3100; the historical 8010/3000 Basket Monster processes are separate.

## Локальный START / STOP (Windows)

В PowerShell из текущего frontend-репозитория:

```powershell
cd C:\PT3\PR\Sportapp\basket\betmonster-basket-web-per100
.\scripts\START_PER100.cmd
.\scripts\STATUS_PER100.cmd
.\scripts\STOP_PER100.cmd
```

START запускает backend из соседнего `per100-website-phase1` на `127.0.0.1:8001`
и этот frontend на `127.0.0.1:3100`, проверяет PostgreSQL read-only identity,
OpenAPI, `/api/v2/leagues`, `/schedule` и Next.js proxy к локальному API.
После `READY` сайт: <http://127.0.0.1:3100/schedule>.
Процессы работают в фоне; окно запуска можно закрыть. Первый запуск может
занять несколько минут из-за компиляции Next.js. Это локальный dev-сервер,
без сборки или deployment на VPS.

Требования: Python с установленными backend-зависимостями, frontend `node_modules`,
Node.js в PATH либо существующий bundled Codex runtime, SSH alias `per100-vps`
с ключом и `LocalForward 127.0.0.1:5434 127.0.0.1:5432` (уже настроен на этой машине).
Пароль берётся из существующего `/root/per100-adminer-ro.credentials` через SSH
без вывода содержимого. Можно использовать `PER100_DB_USER` и
`PER100_DB_PASSWORD` / `PER100_DB_PASSWORD_FILE`; соединение всегда проверяется
на `per100_data`, read-only, отсутствие superuser и прав записи.
Пароль не записывается в логи или PID state. На VPS ничего не изменяется.

Если SSH-туннеля на 5434 нет, START поднимает его самостоятельно.
Если он уже работает, использует его повторно; STOP такой внешний туннель
сохраняет. STOP завершает только собственные деревья процессов по сохранённым
PID и времени создания. Старый Basket Monster на 3000/8010 не затрагивается.
Повторный START проверяет готовность без дубликатов. При частичном запуске
повторный START убирает оставшиеся собственные процессы и запускает заново.
Занятый посторонним процессом порт 8001/3100 вызывает понятную ошибку;
автоматического убийства процесса по номеру порта нет.

Логи сохраняются в `logs\per100` (исключены из Git):

- `startup.log` — действия START/STOP/STATUS, PID, проверки HTTP/БД, ошибки запуска.
- `backend.stdout.log`, `backend.stderr.log` — FastAPI, включая runtime ошибки.
- `frontend.stdout.log`, `frontend.stderr.log` — Next.js, компиляция и runtime ошибки.
- `tunnel.stdout.log`, `tunnel.stderr.log` — SSH, если запущен этим launcher.
- `state.json` — PID и время создания управляемых процессов, без секретов.

```powershell
Get-Content .\logs\per100\startup.log -Tail 50 -Wait
Get-Content .\logs\per100\backend.stderr.log -Tail 50 -Wait
Get-Content .\logs\per100\frontend.stderr.log -Tail 50 -Wait
```

START возвращает код 0 только после проверок готовности. При ошибке он возвращает
ненулевой код, пишет причину и останавливает только поднятые им процессы.
STATUS повторяет HTTP проверки; это не постоянный watchdog. При падении во время
работы подробности остаются в компонентных логах, автоматического перезапуска нет.
Логи дописываются между запусками с временными метками; автоматической ротации нет.
Dev output находится в `.next-dev`, production build — в `.next`; generated
`next-env.d.ts` Next.js может переключать между этими каталогами.

Проверка безопасности supervisor без SSH/БД:
`python -m unittest discover -s scripts -p test_per100_stack.py -v`.

Source design: supplied `C:/Users/Administrator/Downloads/PER100_interactive_website_concept.html`.
The original HTML and its SHA256 are retained. `scripts/import-per100-concept.cjs` extracts
the original CSS, RU/EN copy and home HTML without inventing a new visual design.
Home illustrative stats remain visibly SIMULATED, as in the original concept.

`visual-comparison.json` records identical geometry/fonts of header, hero/title,
illustration, cards, feature grid and footer at 1280px desktop and 393px mobile.
Reference/implementation screenshots are included; the only pixel difference was
the Models button in the shared header. Logo is retained for the user's later replacement.

Actual pages:
- /schedule and /leagues/euroleague/2027: scoped API schedule, local time, official scores/quarters, 2026 coverage warning.
- /games/euroleague/2027/52: 120/200/300s Game Flow, Q1–Q4/OT, distinct event-time/settled/overlap metrics,
  linked possession/event drill-down, pregame team profiles.
- /teams/euroleague/2027/Valencia?game_id=52: real Profile V2 plus pooled PBP Team AS-OF, Season/L5/L10.
- Other league/model/research pages explicitly state unpublished coverage.

Previous /match and WNBA/NBL1 pages remain available in their original shell.
Legacy game_id-only URLs are not redirected to an ambiguous season/league.
API requests use full-identity URLs and network-only service worker policy.

Validation: `tests/e2e/per100.spec.ts` uses real API responses on desktop Chrome/Pixel7,
with screenshots for home, game52 and schedule2026. No mocked basketball data.
Run installed Chrome with Playwright; current local PER100 API on 8001, frontend on 3100.
The separate .next-dev output avoids a dev/build directory collision.
Production Docker builds Next standalone with a build-time internal API URL.

Backend audit and exact SQL/JSON mapping: sibling prod worktree reports/website-phase1/AUDIT_AND_CONTRACT.md.
Known limits: CURRENT/season_final, auth/paid, new live coverage, player/lineup/shot/model/CMS work are outside Phase1.
