@echo off
title FundusMentor 前端 :5173
cd /d "%~dp0..\web-vue"

if not exist node_modules (
    echo [FundusMentor] 首次运行，安装前端依赖（约 1-3 分钟）...
    call npm install --no-audit --no-fund
)

echo [FundusMentor] 前端启动中，稍后访问 http://localhost:5173
echo.
call npm run dev
echo.
echo [FundusMentor] 前端已退出。
pause
