@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title 关中漫游册 · 本地手帖

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [提示] 没有找到 Node.js，将直接用默认浏览器打开 index.html。
  echo        核心功能仍可使用；若要安装到桌面或离线缓存，请先安装 Node.js 再运行 start.bat。
  echo.
  start "" "%~dp0index.html"
  timeout /t 3 >nul
  exit /b 0
)

echo.
echo 正在启动关中漫游册本地服务...
echo 首次运行会自动打开浏览器；关闭窗口或按 Ctrl+C 可停止服务。
echo.
node server.js --open
if errorlevel 1 (
  echo.
  echo 启动失败。请确认 Node.js 可用，或直接双击 index.html 使用。
  pause
)
