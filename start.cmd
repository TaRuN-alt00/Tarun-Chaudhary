@echo off
cd /d "%~dp0"
title Tarun Chaudhary case file
if not exist node_modules call npm install
call npm run dev -- --open
pause
