@echo off
setlocal enabledelayedexpansion
title FundusMentor V2 停止

REM ============================================================
REM  FundusMentor V2 停止脚本
REM  1. 按 .run 中的启动记录结束后端/前端的整棵进程树（含命令行窗口）
REM  2. 清理命令行带 FMV2_ 标记的残留启动窗口
REM  3. 兜底清理仍占用 8080 / 5173 的监听进程
REM ============================================================

set "ROOT=%~dp0"
cd /d "%ROOT%"

echo ============================================================
echo   停止 FundusMentor V2 服务（后端 8080 / 前端 5173）
echo ============================================================
echo.

set "FOUND=0"

REM ---------- 1. 按启动记录结束进程树 ----------
for %%N in (backend web) do (
    if exist "%ROOT%.run\%%N.pid" (
        set "_pid="
        set /p _pid=<"%ROOT%.run\%%N.pid"
        set "_tag=%%N"
        if /i "%%N"=="backend" set "_pat=FMV2_BACKEND"
        if /i "%%N"=="web" set "_pat=FMV2_WEB"
        if defined _pid (
            powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process -Filter ('ProcessId=' + !_pid!); if ($p -and $p.Name -eq 'cmd.exe' -and $p.CommandLine -like '*!_pat!*') { exit 0 } else { exit 1 }" >nul 2>nul
            if not errorlevel 1 (
                taskkill /F /T /PID !_pid! >nul 2>nul
                if not errorlevel 1 (
                    echo   [OK] 已结束 !_tag! 进程树（PID=!_pid!）。
                    set "FOUND=1"
                ) else (
                    echo   [警告] !_tag! 结束失败（PID=!_pid!），请以管理员身份重试。
                )
            ) else (
                echo   [--] !_tag! 的启动记录已失效（PID=!_pid!），继续按端口检查。
            )
        )
        del /Q "%ROOT%.run\%%N.pid" >nul 2>nul
    )
)

REM ---------- 2. 清理残留启动窗口（按命令行标记匹配） ----------
powershell -NoProfile -Command "$n = 0; Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and ($_.CommandLine -like '*FMV2_BACKEND*' -or $_.CommandLine -like '*FMV2_WEB*') } | ForEach-Object { Write-Output ('  [OK] 已结束残留启动窗口 PID=' + $_.ProcessId); & taskkill.exe /F /T /PID $_.ProcessId | Out-Null; $n = $n + 1 }; if ($n -gt 0) { exit 0 } else { exit 1 }"
if not errorlevel 1 set "FOUND=1"

REM ---------- 3. 兜底：清理仍占用端口的监听进程 ----------
for %%P in (8080 5173) do (
    set "_lastpid="
    for /f "tokens=5" %%A in ('netstat -ano ^| findstr ":%%P " ^| findstr "LISTENING"') do (
        if not "%%A"=="!_lastpid!" (
            set "_lastpid=%%A"
            echo   [清理] 端口 %%P 仍有监听进程 PID=%%A，正在结束...
            taskkill /F /T /PID %%A >nul 2>nul
            if not errorlevel 1 (
                echo         已结束。
                set "FOUND=1"
            ) else (
                echo         [警告] 结束失败，请以管理员身份重试。
            )
        )
    )
)

echo.
if "!FOUND!"=="0" (
    echo   没有发现运行中的 FundusMentor V2 服务。
) else (
    echo   服务已全部停止。
)
if exist "%ROOT%.run" rmdir /S /Q "%ROOT%.run" >nul 2>nul
echo.
if not defined FM_NOPAUSE pause
exit /b 0
