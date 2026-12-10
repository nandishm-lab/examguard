@echo off
title ExamGuard Launcher

echo Starting ExamGuard Backend (Port 5000)...
start "ExamGuard - Backend (5000)" cmd /k "cd /d N:\examguard\server && npm run dev"

echo Starting ExamGuard AI Engine (Port 8000)...
start "ExamGuard - AI Engine (8000)" cmd /k "cd /d N:\examguard\ai-engine && .\venv\Scripts\uvicorn.exe main:app --host 127.0.0.1 --port 8000"

echo Starting ExamGuard Frontend (Port 5173)...
start "ExamGuard - Frontend (5173)" cmd /k "cd /d N:\examguard\client && npm run dev"

echo Waiting 5 seconds for servers to start...
timeout /t 5 /nobreak >nul

start http://localhost:5173