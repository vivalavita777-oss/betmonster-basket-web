"""Supervisor safety checks, without starting services or connecting to a DB."""
import pathlib
import tempfile
import unittest
from unittest.mock import patch

import per100_stack as stack


class SupervisorSafetyTests(unittest.TestCase):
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
        state = {"processes": {"backend": {}, "frontend": {}}}
        with patch.object(stack, "alive", return_value=True), patch.object(stack, "log"), \
                patch.object(stack, "check_services") as checks, patch.object(stack, "launch") as launch:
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


if __name__ == "__main__":
    unittest.main()
