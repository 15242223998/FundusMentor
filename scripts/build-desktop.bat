@echo off
setlocal
title FundusMentor 桌面版构建

cd /d "%~dp0.."

echo ============================================================
echo   FundusMentor 桌面版一键构建
echo ============================================================
echo.

where go >nul 2>nul
if errorlevel 1 if not exist "C:\Program Files\Go\bin\go.exe" (
    echo [错误] 未找到 Go，无法编译后端。
    pause & exit /b 1
)

echo [1/5] 构建前端（Vite）...
cd web-vue
call npm run build
if errorlevel 1 goto :err
cd ..

echo.
echo [2/5] 同步前端产物到后端内嵌目录...
robocopy web-vue\dist backend-go\webdist /MIR /NFL /NDL /NJH /NJS >nul
if errorlevel 8 goto :err
echo       已同步 backend-go\webdist

echo.
echo [3/5] 编译后端（隐藏控制台窗口）...
cd backend-go
if not exist dist mkdir dist
set "GOEXE=go"
where go >nul 2>nul
if errorlevel 1 set "GOEXE=C:\Program Files\Go\bin\go.exe"
"%GOEXE%" build -trimpath -ldflags "-s -w -H windowsgui" -o dist\fundusmentor-server.exe .
if errorlevel 1 goto :err
cd ..
echo       已生成 backend-go\dist\fundusmentor-server.exe

echo.
echo [4/5] 组装运行资源（配置 / 推理脚本 / 模型权重）...
REM clean stale artifacts so nothing extra is packaged
if exist backend-go\dist\storage rmdir /S /Q backend-go\dist\storage
del /Q backend-go\dist\FundusMentor-backend.exe 2>nul
del /Q "backend-go\dist\FundusMentor-backend.exe~" 2>nul
if not exist backend-go\dist\config mkdir backend-go\dist\config
copy /Y backend-go\config\config.yaml backend-go\dist\config\ >nul
if not exist backend-go\dist\infer-local-script mkdir backend-go\dist\infer-local-script
if exist backend-go\dist\infer-local-script\best.pth del /Q backend-go\dist\infer-local-script\best.pth
copy /Y infer-local-script\infer.py backend-go\dist\infer-local-script\ >nul
copy /Y infer-local-script\check_fundus.py backend-go\dist\infer-local-script\ >nul
echo       同步模型目录 pth（按模块拼音分目录，当前含权重约 321MB，请稍候）...
robocopy pth backend-go\dist\pth /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto :err

echo.
echo [5/5] 打包桌面程序（Electron，首次运行需下载依赖）...
cd desktop
if not exist node_modules (
    call npm install --no-audit --no-fund
    if errorlevel 1 goto :err
)
call npx electron-builder --win dir
if errorlevel 1 goto :err
cd ..

echo.
echo ============================================================
echo   构建完成！
echo   产物位置：FundusMentor-桌面版\win-unpacked\FundusMentor.exe
echo   双击即可运行（无需浏览器、无黑窗口）。
echo   如需分发，把整个 win-unpacked 文件夹打包为 zip 即可。
echo ============================================================
echo.
pause
exit /b 0

:err
echo.
echo [错误] 构建失败，请查看上方报错信息。
echo.
pause
exit /b 1
