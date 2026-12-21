@echo off
setlocal
set "ROOT=%~dp0"
echo [release-both] CI-First 发版
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%release.ps1" %*
if errorlevel 1 exit /b 1

echo [release-both] 官网双托管部署
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\deploy-site.ps1" -Target both
if errorlevel 1 exit /b 1

echo [release-both] 游戏 Cloudflare 部署（Containers + 反代）
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%scripts\deploy-game.ps1" -Mode both
if errorlevel 1 exit /b 1

echo [release-both] 全部完成
exit /b 0
