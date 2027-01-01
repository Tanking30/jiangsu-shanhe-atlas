@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 请先安装 Node.js 22.12 或更新版本。
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  echo 请先在此目录运行 npm ci 和 npm run build。
  pause
  exit /b 1
)
echo 江苏 · 山河漫游：本地非商业教学演示
echo 请打开 http://127.0.0.1:4173
echo 保持本窗口开启，按 Ctrl+C 停止。
node server/index.mjs --demo
pause
