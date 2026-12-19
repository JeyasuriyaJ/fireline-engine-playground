@echo off
cd /d "%~dp0"
set "URL=http://127.0.0.1:8001/"
if exist ".venv\Scripts\python.exe" (
  echo Starting THE FIRELINE using local .venv at %URL%
  ".venv\Scripts\python.exe" -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1
) else if exist "%LOCALAPPDATA%\Temp\fireline-test-venv\Scripts\python.exe" (
  echo Starting THE FIRELINE using fireline-test-venv at %URL%
  "%LOCALAPPDATA%\Temp\fireline-test-venv\Scripts\python.exe" -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1
) else (
  echo [WARN] No local .venv found. Install offline first:
  echo   python -m venv .venv
  echo   .venv\Scripts\python.exe -m pip install --no-index --find-links wheelhouse -r requirements.txt
  python -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1
)
pause
