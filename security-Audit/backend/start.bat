@echo off
chcp 65001 >nul
title 安全审核 AI 助手 - 后端服务

echo ====================================
echo   安全审核 AI 助手 - 后端启动中...
echo ====================================
echo.

:: 检查 Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [错误] 未检测到 Node.js，请先安装：
    echo   https://nodejs.org/zh-cn/download
    echo.
    pause
    exit /b 1
)

for /f "tokens=*" %%i in ('node -v') do set NODE_VER=%%i
echo [OK] Node.js 版本：%NODE_VER%

:: 检查并安装依赖
if not exist "node_modules" (
    echo.
    echo [提示] 首次运行，正在安装依赖（需要几分钟）...
    npm install
    if %errorlevel% neq 0 (
        echo [错误] 依赖安装失败，请检查网络连接
        pause
        exit /b 1
    )
    echo [OK] 依赖安装完成
)

:: 检查端口占用
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul 2>&1
if %errorlevel% equ 0 (
    echo.
    echo [警告] 端口 3000 已被占用，尝试使用 3001...
    set PORT=3001
    echo 请在插件设置中将后端地址改为 http://localhost:3001
)

echo.
echo [OK] 服务启动成功，请保持此窗口开启
if "%PORT%"=="" (
    echo      后端地址：http://localhost:3000
    echo      文档管理：http://localhost:3000/index.html
) else (
    echo      后端地址：http://localhost:%PORT%
    echo      文档管理：http://localhost:%PORT%/index.html
)
echo.
echo 按 Ctrl+C 可停止服务
echo ====================================
echo.

node server.js

pause
