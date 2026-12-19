@echo off
rem Z-Swarm: install dependencies and start the server, then open http://127.0.0.1:8000
cd /d "%~dp0"
python -m pip install -r requirements.txt
start "" http://127.0.0.1:8000
python -m uvicorn backend:app --port 8000
pause
