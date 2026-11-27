@echo off
rem Windows launcher entry: DSH's MCP client spawns this file, which runs the
rem same launcher with the `node` found on PATH (that process only needs to run
rem this script; the launcher itself re-execs REA under a supported release).
node "%~dp0launcher.mjs" %*
