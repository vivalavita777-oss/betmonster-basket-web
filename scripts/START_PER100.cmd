@echo off
setlocal
cd /d "%~dp0.."
python "%~dp0per100_stack.py" start %*
exit /b %ERRORLEVEL%
