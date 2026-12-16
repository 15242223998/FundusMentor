@echo off
title FundusMentor 后端 :8080
cd /d "%~dp0..\backend-go"

REM Go 未写入 PATH 时兜底到默认安装位置
set "GOEXE=go"
where go >nul 2>nul
if errorlevel 1 if exist "C:\Program Files\Go\bin\go.exe" set "GOEXE=C:\Program Files\Go\bin\go.exe"

echo [FundusMentor] 后端启动中，工作目录: %CD%
echo [FundusMentor] 启动时会自检 Python 环境与模型权重，异常会直接报错
echo.
"%GOEXE%" run .
echo.
echo [FundusMentor] 后端已退出（若上方有红色报错，请按提示处理）。
pause
