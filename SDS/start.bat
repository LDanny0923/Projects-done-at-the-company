@echo off
chcp 65001 >nul
title SDS AI 生成工具

:: 检查 Node.js
where node >nul 2>&1
if errorlevel 1 (
    echo [错误] 未找到 Node.js，请先安装 Node.js
    pause
    exit /b 1
)

:: 检查 API Key 环境变量
if "%ANTHROPIC_AUTH_TOKEN%"=="" (
    echo [错误] 未检测到 ANTHROPIC_AUTH_TOKEN 环境变量
    echo 请先在系统环境变量中配置 API Key，然后重新运行
    pause
    exit /b 1
)

:: 检查依赖
if not exist node_modules (
    echo 正在安装依赖...
    npm install
)

:: 检查端口占用
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul 2>&1
if not errorlevel 1 (
    echo [提示] 端口 3000 已被占用，尝试关闭旧进程...
    for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3000 " ^| findstr "LISTENING"') do taskkill /PID %%a /F >nul 2>&1
    timeout /t 1 >nul
)

:: 获取本机局域网 IP
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /C:"IPv4"') do (
    set LAN_IP=%%a
    goto :found_ip
)
:found_ip
set LAN_IP=%LAN_IP: =%

echo.
echo ============================================
echo   SDS AI 生成工具已启动
echo ============================================
echo   本机访问：http://localhost:3000
echo   同事访问：http://%LAN_IP%:3000
echo ============================================
echo   将上方「同事访问」地址发给同事即可
echo   同事无需安装任何软件，直接打开浏览器使用
echo ============================================
echo.

start "" http://localhost:3000
node server.js
pause
