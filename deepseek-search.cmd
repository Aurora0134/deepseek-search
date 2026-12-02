@echo off
rem deepseek-search shim (cmd) - forwards to deepseek-search.mjs in the same directory
node "%~dp0deepseek-search.mjs" %*
