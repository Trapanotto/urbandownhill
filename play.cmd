@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
if not exist dist call npm run build
echo Starting Trapanotto Urban Downhill. Close this window to stop the game.
call npx vite preview --port 5199 --open
pause
