@echo off
rem Reads Zara and Massimo Dutti for Forma in a Chrome window, and opens links from them that were pasted into Forma.
rem Close this window to stop. See docs\operations\home-reader.md.
title Forma, the reader at home
cd /d "%~dp0.."
call npm run -s home -- %*
echo.
echo It has ended. You can close this window.
pause >nul
