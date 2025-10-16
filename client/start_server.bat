@echo off
start cmd /k "python -m http.server 5500"
start chrome http://localhost:5500
