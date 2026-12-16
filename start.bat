@echo off
setlocal enabledelayedexpansion
title FundusMentor V2 启动

REM ============================================================
REM  FundusMentor V2 开发启动脚本（检测维护用）
REM  用法：
REM    start.bat             启动 后端(8080) + 前端(5173)
REM    start.bat all         同上
REM    start.bat web         只启动前端（Vue 开发服务）
REM    start.bat backend     只启动后端（Go 服务）
REM  说明：
REM    - 已在运行的组件会自动跳过，不会重复启动
REM    - 启动记录保存在 .run 目录，供 stop.bat 精确关闭
REM    - 停止请双击 stop.bat
REM ============================================================

set "ROOT=%~dp0"
cd /d "%ROOT%"

set "MODE=all"
if not "%~1"=="" set "MODE=%~1"
set "NOBROWSER=0"
if /i "%~2"=="nobrowser" set "NOBROWSER=1"
if /i "%MODE%"=="frontend" set "MODE=web"
if /i "%MODE%"=="前端" set "MODE=web"
if /i "%MODE%"=="api" set "MODE=backend"
if /i "%MODE%"=="后端" set "MODE=backend"

set "VALID=0"
if /i "%MODE%"=="all" set "VALID=1"
if /i "%MODE%"=="web" set "VALID=1"
if /i "%MODE%"=="backend" set "VALID=1"
if "%VALID%"=="0" (
    echo [错误] 未知参数：%~1
    echo        用法：start.bat [all ^| web ^| backend]
    goto :finish
)

if not exist "%ROOT%.run" mkdir "%ROOT%.run"

echo ============================================================
echo   FundusMentor V2 启动
echo ============================================================
echo.

if /i not "%MODE%"=="web" call :start_backend
if /i not "%MODE%"=="backend" call :start_web

if /i "%MODE%"=="backend" (
    call :wait_backend
) else (
    call :wait_web
    call :open_browser
    if /i "%MODE%"=="all" call :wait_backend
)

echo.
echo ------------------------------------------------------------
if /i not "%MODE%"=="backend" (
    echo   前端界面：http://localhost:5173
)
if /i not "%MODE%"=="web" (
    echo   后端接口：http://127.0.0.1:8080/api/health
)
echo   停止服务：双击 stop.bat（关闭后端与前端）
echo ------------------------------------------------------------
goto :finish


REM ============================================================
REM  子过程
REM ============================================================

:start_backend
set "PID8080="
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":8080 " ^| findstr "LISTENING"') do if not defined PID8080 set "PID8080=%%a"
if defined PID8080 (
    curl -s -f -m 2 http://127.0.0.1:8080/api/health >nul 2>nul
    if not errorlevel 1 (
        echo [跳过] 后端已在运行（8080 端口，PID=%PID8080%）。
    ) else (
        echo [警告] 8080 端口被其他程序占用（PID=%PID8080%），未启动后端。
    )
    exit /b 0
)
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -like '*FMV2_BACKEND*' } | Select-Object -First 1; if ($p) { exit 0 } else { exit 1 }" >nul 2>nul
if not errorlevel 1 (
    echo [跳过] 后端正在启动中。
    exit /b 0
)
where go >nul 2>nul
if errorlevel 1 (
    if exist "C:\Program Files\Go\bin\go.exe" (
        set "PATH=C:\Program Files\Go\bin;%PATH%"
    ) else (
        echo [错误] 未找到 Go 环境，无法启动后端。
        exit /b 1
    )
)
if not exist "%ROOT%infer-local-script\best.pth" (
    echo [错误] 缺少模型权重文件：infer-local-script\best.pth
    exit /b 1
)
if exist "%ROOT%.run\backend.lock" (
    powershell -NoProfile -Command "if (((Get-Date) - (Get-Item '%ROOT%.run\backend.lock').LastWriteTime).TotalSeconds -gt 15) { Remove-Item '%ROOT%.run\backend.lock' -Recurse -Force; exit 0 } else { exit 1 }" >nul 2>nul
    if errorlevel 1 (
        echo [跳过] 后端正在启动中。
        exit /b 0
    )
)
mkdir "%ROOT%.run\backend.lock" 2>nul
if errorlevel 1 (
    echo [跳过] 后端正在启动中。
    exit /b 0
)
echo [启动] 后端（Go + Gin，端口 8080）...
powershell -NoProfile -Command "$p = Start-Process -FilePath 'cmd.exe' -ArgumentList '/k','go run . & rem FMV2_BACKEND' -WorkingDirectory '%ROOT%backend-go' -PassThru; $p.Id" > "%ROOT%.run\backend.pid" 2>nul
rmdir "%ROOT%.run\backend.lock" >nul 2>nul
exit /b 0

:start_web
set "PID5173="
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5173 " ^| findstr "LISTENING"') do if not defined PID5173 set "PID5173=%%a"
if defined PID5173 (
    echo [跳过] 前端已在运行（5173 端口，PID=%PID5173%）。
    exit /b 0
)
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -like '*FMV2_WEB*' } | Select-Object -First 1; if ($p) { exit 0 } else { exit 1 }" >nul 2>nul
if not errorlevel 1 (
    echo [跳过] 前端正在启动中。
    exit /b 0
)
where npm >nul 2>nul
if errorlevel 1 (
    echo [错误] 未找到 Node.js / npm，请安装 Node.js 18+ 后重试。
    exit /b 1
)
if not exist "%ROOT%web-vue\node_modules" (
    echo [准备] 首次运行，安装前端依赖（约 1-3 分钟）...
    pushd "%ROOT%web-vue"
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        popd
        echo [错误] 前端依赖安装失败，请检查网络后重试。
        exit /b 1
    )
    popd
)
if exist "%ROOT%.run\web.lock" (
    powershell -NoProfile -Command "if (((Get-Date) - (Get-Item '%ROOT%.run\web.lock').LastWriteTime).TotalSeconds -gt 15) { Remove-Item '%ROOT%.run\web.lock' -Recurse -Force; exit 0 } else { exit 1 }" >nul 2>nul
    if errorlevel 1 (
        echo [跳过] 前端正在启动中。
        exit /b 0
    )
)
mkdir "%ROOT%.run\web.lock" 2>nul
if errorlevel 1 (
    echo [跳过] 前端正在启动中。
    exit /b 0
)
echo [启动] 前端（Vue3 + Vite，端口 5173）...
powershell -NoProfile -Command "$p = Start-Process -FilePath 'cmd.exe' -ArgumentList '/k','npm run dev & rem FMV2_WEB' -WorkingDirectory '%ROOT%web-vue' -PassThru; $p.Id" > "%ROOT%.run\web.pid" 2>nul
rmdir "%ROOT%.run\web.lock" >nul 2>nul
exit /b 0

:wait_backend
echo [等待] 后端就绪（自检 Python 环境与模型，最长 90 秒）...
set "BACK_OK=0"
for /l %%i in (1,1,45) do (
    if "!BACK_OK!"=="0" (
        curl -s -f -m 2 http://127.0.0.1:8080/api/health >nul 2>nul
        if not errorlevel 1 (
            set "BACK_OK=1"
        ) else (
            ping -n 3 127.0.0.1 >nul
        )
    )
)
if "!BACK_OK!"=="1" (
    echo [OK] 后端已就绪。
) else (
    echo [警告] 后端 90 秒内未就绪，请查看后端命令行窗口中的报错。
)
exit /b 0

:wait_web
echo [等待] 前端就绪...
set "WEB_OK=0"
for /l %%i in (1,1,30) do (
    if "!WEB_OK!"=="0" (
        curl -s -f -m 2 http://127.0.0.1:5173/ >nul 2>nul
        if not errorlevel 1 (
            set "WEB_OK=1"
        ) else (
            ping -n 2 127.0.0.1 >nul
        )
    )
)
if "!WEB_OK!"=="1" (
    echo [OK] 前端已就绪。
) else (
    echo [警告] 前端 30 秒内未就绪，请查看前端命令行窗口中的报错。
)
exit /b 0

:open_browser
if "%NOBROWSER%"=="1" exit /b 0
if not "!WEB_OK!"=="1" exit /b 0
start "" "http://localhost:5173"
exit /b 0

:finish
echo.
if not defined FM_NOPAUSE pause
exit /b 0
