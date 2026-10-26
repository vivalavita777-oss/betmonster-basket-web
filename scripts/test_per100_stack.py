"""Supervisor safety checks, without starting services or connecting to a DB."""
import pathlib
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import per100_stack as stack


class SupervisorSafetyTests(unittest.TestCase):
    def test_default_credentials_use_api_readonly_role_without_logging_secret(self):
        result = stack.subprocess.CompletedProcess([], 0, stdout="PER100_API_RO_PASSWORD=fake-api-secret\n")
        with patch.dict(stack.os.environ, {}, clear=True), \
                patch.object(stack.subprocess, "run", return_value=result) as run, \
                patch.object(stack, "log") as output, patch.object(stack, "SECRETS", []):
            env = stack.credentials()
            self.assertEqual(env["PER100_DB_USER"], "per100_api_ro")
            self.assertEqual(env["PER100_DB_PASSWORD"], "fake-api-secret")
            self.assertIn("PER100_API_RO_PASSWORD", run.call_args.args[0][-1])
            self.assertNotIn("adminer", run.call_args.args[0][-1])
            self.assertNotIn("fake-api-secret", str(output.call_args_list))

    def test_readonly_session_does_not_allow_a_role_with_write_privileges(self):
        conn = MagicMock()
        conn.cursor.return_value.__enter__.return_value.fetchone.return_value = (
            "per100_data", "per100_adminer_ro", "on", False, True)
        with patch("psycopg2.connect", return_value=conn), patch.object(stack, "log"):
            with self.assertRaisesRegex(RuntimeError, "role=per100_adminer_ro.*writes=True"):
                stack.check_database({"PER100_DB_USER": "per100_adminer_ro", "PER100_DB_PASSWORD": "fake"})
        conn.close.assert_called_once()

    def test_pid_reuse_is_not_owned(self):
        with patch.object(stack, "process_stamp", return_value="new-birth"):
            self.assertFalse(stack.alive({"pid": 123, "created": "old-birth"}))

    def test_missing_stamp_cannot_match_dead_process(self):
        with patch.object(stack, "process_stamp", return_value=None):
            self.assertFalse(stack.alive({"pid": 123, "created": None}))

    def test_stop_does_not_kill_reused_pid(self):
        state = {"processes": {"backend": {"pid": 123, "created": "old-birth"}}}
        with patch.object(stack, "alive", return_value=False), patch.object(stack, "log"), \
                patch.object(stack, "save_state"), patch.object(stack.subprocess, "run") as run:
            stack.stop(state)
            run.assert_not_called()
            self.assertEqual(state["processes"], {})

    def test_unmanaged_port_is_not_stopped(self):
        with patch.object(stack, "port_open", return_value=True), \
                patch.object(stack, "stop") as stop, patch.object(stack, "launch") as launch:
            with self.assertRaisesRegex(RuntimeError, "unmanaged process"):
                stack.start({"processes": {}})
            stop.assert_not_called()
            launch.assert_not_called()

    def test_existing_services_are_not_duplicated(self):
        state = {"processes": {"backend": {}, "frontend": {}},
                 "database": {"port": 5434, "tunnel": "external"}}
        with patch.object(stack, "alive", return_value=True), patch.object(stack, "log"), \
                patch.object(stack, "check_services") as checks, patch.object(stack, "launch") as launch, \
                patch.object(stack, "credentials", return_value={}), patch.object(stack, "check_database"):
            stack.start(state)
            checks.assert_called_once_with(state)
            launch.assert_not_called()

    def test_secret_is_redacted_in_console_and_log(self):
        with tempfile.TemporaryDirectory() as temporary, \
                patch.object(stack, "LOGS", pathlib.Path(temporary)), \
                patch.object(stack, "SECRETS", ["fake-secret"]), patch("builtins.print") as output:
            stack.log("diagnostic fake-secret")
            self.assertNotIn("fake-secret", (pathlib.Path(temporary) / "startup.log").read_text())
            self.assertIn("[REDACTED]", output.call_args.args[0])

    def test_database_check_uses_selected_port_and_closes_connection(self):
        conn = MagicMock()
        conn.cursor.return_value.__enter__.return_value.fetchone.return_value = (
            'per100_data', 'per100_api_ro', 'on', False, False)
        with patch('psycopg2.connect', return_value=conn) as connect, patch.object(stack, 'log'):
            stack.check_database({'PER100_DB_USER': 'per100_api_ro', 'PER100_DB_PASSWORD': 'fake',
                                  'PER100_DB_PORT': '5438'})
        self.assertEqual(connect.call_args.kwargs['port'], 5438)
        self.assertEqual(connect.call_args.kwargs['options'],
                         '-c default_transaction_read_only=on -c statement_timeout=5000')
        conn.close.assert_called_once()

    def test_tunnel_uses_resolved_key_and_explicit_forward_without_alias_forwards(self):
        config = ('hostname 192.0.2.8\nuser tester\nport 2222\n'
                  'identityfile ~/.ssh/example_key\nlocalforward 5434 127.0.0.1:5432\n')
        result = stack.subprocess.CompletedProcess([], 0, stdout=config)
        with patch.object(stack.subprocess, 'run', return_value=result):
            command = stack.tunnel_command(5438)
        self.assertIn('NUL', command)
        self.assertEqual(command[command.index('-L')+1], '127.0.0.1:5438:127.0.0.1:5432')
        self.assertEqual(command[-1], '192.0.2.8')
        self.assertIn('2222', command)
        self.assertIn('StrictHostKeyChecking=yes', command)
        self.assertNotIn('ClearAllForwardings=yes', command)
        self.assertNotIn('per100-vps', command)
        self.assertFalse(any('5434' in arg for arg in command))

    def test_healthy_foreign_tunnel_is_verified_and_never_owned(self):
        env, state = {}, {'processes': {}}
        with patch.object(stack, 'port_open', return_value=True), \
                patch.object(stack, 'check_database') as probe, patch.object(stack, 'launch') as launch, \
                patch.object(stack, 'save_state'), patch.object(stack, 'log'):
            stack.prepare_tunnel(env, state)
        probe.assert_called_once_with(env)
        launch.assert_not_called()
        self.assertEqual(state['processes'], {})
        self.assertEqual(state['database']['tunnel'], 'external')

    def test_dead_foreign_tunnel_falls_back_to_own_verified_port(self):
        import psycopg2
        env, state = {}, {'processes': {}}
        def launched(name, command, cwd, environ, target):
            target['processes'][name] = {'pid': 456, 'created': 'owned'}
        with patch.object(stack, 'port_open', return_value=True), \
                patch.object(stack, 'check_database', side_effect=[psycopg2.OperationalError('stale'), None]) as probe, \
                patch.object(stack, 'free_tunnel_port', return_value=5436), \
                patch.object(stack, 'tunnel_command', return_value=['ssh', 'owned-forward']), \
                patch.object(stack, 'launch', side_effect=launched), patch.object(stack, 'wait_port'), \
                patch.object(stack, 'save_state'), patch.object(stack, 'log'):
            stack.prepare_tunnel(env, state)
        self.assertEqual(probe.call_count, 2)
        self.assertEqual(env['PER100_DB_PORT'], '5436')
        self.assertEqual(state['database'], {'host': '127.0.0.1', 'port': 5436, 'tunnel': 'managed'})
        self.assertEqual(list(state['processes']), ['tunnel'])

    def test_wrong_database_identity_does_not_fall_back(self):
        with patch.object(stack, 'port_open', return_value=True), \
                patch.object(stack, 'check_database', side_effect=RuntimeError('identity mismatch')), \
                patch.object(stack, 'launch') as launch:
            with self.assertRaisesRegex(RuntimeError, 'identity mismatch'):
                stack.prepare_tunnel({}, {'processes': {}})
        launch.assert_not_called()

    def test_failed_owned_handshake_is_bounded_and_never_starts_backend(self):
        import psycopg2
        with patch.object(stack, 'port_open', return_value=False), \
                patch.object(stack, 'free_tunnel_port', return_value=5434), \
                patch.object(stack, 'tunnel_command', return_value=['ssh']), \
                patch.object(stack, 'launch') as launch, patch.object(stack, 'wait_port'), \
                patch.object(stack, 'check_database', side_effect=psycopg2.OperationalError('down')) as probe, \
                patch.object(stack.time, 'sleep'), patch.object(stack, 'log'):
            with self.assertRaises(psycopg2.OperationalError):
                stack.prepare_tunnel({}, {'processes': {}})
        self.assertEqual(probe.call_count, 3)
        self.assertEqual(launch.call_args.args[0], 'tunnel')
        self.assertEqual(launch.call_count, 1)

    def test_free_port_skips_bound_ports(self):
        first, second = MagicMock(), MagicMock()
        first.__enter__.return_value.bind.side_effect = OSError('occupied')
        with patch.object(stack.socket, 'socket', side_effect=[first, second]):
            self.assertEqual(stack.free_tunnel_port(), 5435)

    def test_stop_kills_only_tracked_births_and_clears_port_metadata(self):
        state = {'processes': {name: {'pid': pid, 'created': 'owned'}
                              for name, pid in [('frontend', 101), ('backend', 102), ('tunnel', 103)]},
                 'database': {'port': 5436, 'tunnel': 'managed'}}
        active = {101, 102, 103}
        def kill(command, **kwargs):
            active.remove(int(command[2]))
            return stack.subprocess.CompletedProcess(command, 0)
        with patch.object(stack, 'alive', side_effect=lambda record: record['pid'] in active), \
                patch.object(stack.subprocess, 'run', side_effect=kill) as run, \
                patch.object(stack, 'save_state'), patch.object(stack, 'log'):
            stack.stop(state)
        self.assertEqual([call.args[0][2] for call in run.call_args_list], ['101', '102', '103'])
        self.assertEqual(state, {'processes': {}})

    def test_start_failure_rolls_back_only_processes_registered_by_launch(self):
        state = {'processes': {}}
        env = {'PER100_DB_PORT': '5437'}
        def prepared(environ, target):
            target['processes']['tunnel'] = {'pid': 103, 'created': 'owned'}
        with patch.object(stack, 'port_open', return_value=False), \
                patch.object(stack, 'credentials', return_value=env), \
                patch.object(stack, 'prepare_tunnel', side_effect=prepared), \
                patch.object(stack, 'prepare_cache_tunnel'), \
                patch.object(stack, 'launch', side_effect=RuntimeError('backend failed')), \
                patch.object(stack, 'stop') as stop, patch.object(stack, 'log'):
            with self.assertRaisesRegex(RuntimeError, 'backend failed'):
                stack.start(state)
        stop.assert_called_once_with(state)
        self.assertEqual(list(state['processes']), ['tunnel'])

    def test_cache_forward_uses_db1_and_own_port_and_is_stopped_by_owner(self):
        env,state={}, {'processes':{}}
        probe=MagicMock()
        result=stack.subprocess.CompletedProcess([],0,stdout='{"per100_per100_private":{"IPAddress":"172.18.0.2"}}')
        def launched(name,command,cwd,environ,target):
            target['processes'][name]={'pid':104,'created':'owned'}
        with patch.object(stack.subprocess,'run',return_value=result), \
                patch.object(stack,'tunnel_command',return_value=['ssh','-L','old','host']), \
                patch.object(stack,'launch',side_effect=launched) as launch, \
                patch.object(stack,'wait_port'),patch.object(stack,'save_state'),patch.object(stack,'log'), \
                patch('redis.Redis',return_value=probe) as client:
            stack.prepare_cache_tunnel(env,state)
        command=launch.call_args.args[1]
        self.assertNotIn(':6381:',command[2])
        self.assertIn(':172.18.0.2:6379',command[2])
        self.assertEqual(client.call_args.kwargs['db'],1)
        self.assertEqual(env['PER100_CACHE_ENABLED'],'1')
        self.assertEqual(list(state['processes']),['cache_tunnel'])
        probe.close.assert_called_once()
        with patch.object(stack,'alive',return_value=False),patch.object(stack,'save_state'),patch.object(stack,'log'):
            stack.stop(state)
        self.assertEqual(state,{'processes':{}})

    def test_disabled_cache_does_not_start_a_tunnel(self):
        env={'PER100_CACHE_ENABLED':'0'}
        with patch.object(stack,'launch') as launch,patch.object(stack.subprocess,'run') as run:
            stack.prepare_cache_tunnel(env,{'processes':{}})
        launch.assert_not_called();run.assert_not_called()

    def test_cache_outage_does_not_block_backend_start(self):
        env,state={}, {'processes':{}}
        with patch.object(stack,'port_open',return_value=False), \
                patch.object(stack,'credentials',return_value=env), \
                patch.object(stack,'prepare_tunnel'), \
                patch.object(stack,'prepare_cache_tunnel',side_effect=RuntimeError('cache down')), \
                patch.object(stack,'launch',side_effect=RuntimeError('backend reached')) as launch, \
                patch.object(stack,'save_state'),patch.object(stack,'stop'),patch.object(stack,'log'):
            with self.assertRaisesRegex(RuntimeError,'backend reached'):
                stack.start(state)
        self.assertEqual(launch.call_args.args[0],'backend')
        self.assertEqual(launch.call_args.args[3]['PER100_CACHE_ENABLED'],'0')


    def test_status_cannot_report_ready_from_cached_http_with_a_dead_owned_tunnel(self):
        state = {'processes': {'tunnel': {'pid': 103, 'created': 'owned'}},
                 'database': {'port': 5437, 'tunnel': 'managed'}}
        with patch.object(stack, 'alive', return_value=False), patch.object(stack, 'http') as http:
            with self.assertRaisesRegex(RuntimeError, 'Managed SSH tunnel is not running'):
                stack.check_services(state)
        http.assert_not_called()


if __name__ == "__main__":
    unittest.main()
