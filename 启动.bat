@echo off
setlocal enabledelayedexpansion
title FundusMentor 启动器

cd /d "%~dp0"

echo ============================================================
echo   FundusMentor  糖尿病视网膜病变眼底分级辅助系统
echo ============================================================
echo.

REM ---------- 0. 环境检查 ----------
where go >nul 2>nul
if errorlevel 1 (
    if not exist "C:\Program Files\Go\bin\go.exe" (
        echo [错误] 未找到 Go 环境。
        echo        请安装 Go 1.21+ 并确保 go.exe 在 PATH 中后重试。
        echo.
        pause
        exit /b 1
    )
)

where node >nul 2>nul
if errorlevel 1 (
    echo [错误] 未找到 Node.js。
    echo        请安装 Node.js 18+ 并确保 node.exe 在 PATH 中后重试。
    echo.
    pause
    exit /b 1
)

if not exist "infer-local-script\best.pth" (
    echo [错误] 缺少模型权重文件：infer-local-script\best.pth
    echo.
    pause
    exit /b 1
)

REM ---------- 1. 端口占用检测，避免重复启动 ----------
set "BACK_UP=0"
set "WEB_UP=0"
netstat -ano | findstr ":8080" | findstr "LISTENING" >nul 2>nul && set "BACK_UP=1"
netstat -ano | findstr ":5173" | findstr "LISTENING" >nul 2>nul && set "WEB_UP=1"

REM ---------- 2. 前端依赖 ----------
if "%WEB_UP%"=="0" (
    if not exist "web-vue\node_modules" (
        echo [1/3] 首次运行，安装前端依赖，约 1-3 分钟，请耐心等待...
        pushd web-vue
        call npm install --no-audit --no-fund
        if errorlevel 1 (
            popd
            echo [错误] 前端依赖安装失败，请检查网络后重试。
            echo.
            pause
            exit /b 1
        )
        popd
        echo       依赖安装完成。
        echo.
    )
)

REM ---------- 3. 启动后端 ----------
if "%BACK_UP%"=="1" (
    echo [2/3] 8080 端口已在监听，后端已在运行，跳过启动。
) else (
    echo [2/3] 启动后端（Go + Gin，端口 8080）...
    echo       首次启动需编译，约 30-60 秒。
    start "FundusMentor 后端 :8080" /d "%~dp0scripts" cmd /k run-backend.bat
)

REM ---------- 4. 启动前端 ----------
if "%WEB_UP%"=="1" (
    echo [3/3] 5173 端口已在监听，前端已在运行，跳过启动。
) else (
    echo [3/3] 启动前端（Vue3 + Vite，端口 5173）...
    start "FundusMentor 前端 :5173" /d "%~dp0scripts" cmd /k run-web.bat
)

echo.
echo ------------------------------------------------------------
echo   正在等待服务就绪，就绪后会自动打开浏览器
echo   如需手动访问：http://localhost:5173
echo ------------------------------------------------------------
echo.

REM ---------- 5. 轮询后端健康检查（最多 90 秒） ----------
set "READY=0"
for /l %%i in (1,1,60) do (
    curl -s -m 2 http://127.0.0.1:8080/api/health >nul 2>nul
    if not errorlevel 1 (
        set "READY=1"
        goto :ready
    )
    "%SystemRoot%\System32\timeout.exe" /t 2 /nobreak >nul
)

:ready
if "!READY!"=="1" (
    echo [OK] 后端已就绪。
    "%SystemRoot%\System32\timeout.exe" /t 3 /nobreak >nul
    echo [OK] 打开浏览器...
    start "" "http://localhost:5173"
) else (
    echo [警告] 后端 120 秒内未就绪。
    echo        请查看「FundusMentor 后端 :8080」窗口中的报错信息。
    echo        常见原因：Python 环境自检未通过（infer.python_exe 指向的解释器缺少 torch）。
)

echo.
echo ============================================================
echo   使用说明
echo ------------------------------------------------------------
echo   前端页面：http://localhost:5173
echo   后端接口：http://localhost:8080/api/health
echo.
echo   关闭系统：关闭「后端」「前端」两个命令行窗口，
echo             或双击 scripts\stop.bat 一键关闭。
echo ============================================================
echo.
pause
