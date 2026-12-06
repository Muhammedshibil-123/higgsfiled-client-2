@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Install the LTS version from https://nodejs.org and run this again. & pause & exit /b 1)
node -v
echo Installing packages. The first time can take a few minutes...
call npx --yes pnpm@10.28.0 install --frozen-lockfile --ignore-scripts --registry=https://registry.npmjs.org/ || (echo Install failed. & pause & exit /b 1)
echo.
echo When you see "Ready", open http://localhost:3000   Close this window to stop.
call node node_modules\next\dist\bin\next dev -H 127.0.0.1 -p 3000
pause
