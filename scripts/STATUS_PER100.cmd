@echo off
setlocal
cd /d "%~dp0.."
python "%~dp0per100_stack.py" status %*
exit /b %ERRORLEVEL%
