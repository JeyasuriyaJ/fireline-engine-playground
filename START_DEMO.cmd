@echo off
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1
) else if exist "%LOCALAPPDATA%\Temp\fireline-test-venv\Scripts\python.exe" (
  "%LOCALAPPDATA%\Temp\fireline-test-venv\Scripts\python.exe" -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1
) else (
  echo Install Python dependencies first: python -m pip install -r requirements.txt
  python -m uvicorn api.demo:app --host 127.0.0.1 --port 8001 --workers 1
)
pause
