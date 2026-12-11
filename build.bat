@echo off
chcp 65001 >nul
cd /d "%~dp0"
if errorlevel 1 exit /b 1
echo ==============================
echo   学习工作台 - 打包脚本
echo ==============================
echo.

if not defined STUDY_WORKBENCH_PYTHON if exist "desktop-python.txt" set /p STUDY_WORKBENCH_PYTHON=<"desktop-python.txt"
if not defined STUDY_WORKBENCH_PYTHON if exist ".venv\Scripts\python.exe" set "STUDY_WORKBENCH_PYTHON=%~dp0.venv\Scripts\python.exe"
if not defined STUDY_WORKBENCH_PYTHON set "STUDY_WORKBENCH_PYTHON=python.exe"

"%STUDY_WORKBENCH_PYTHON%" -m PyInstaller --version >nul 2>nul
if errorlevel 1 (
    echo 未找到 PyInstaller，请先安装：
    echo   "%STUDY_WORKBENCH_PYTHON%" -m pip install pyinstaller
    pause
    exit /b 1
)

echo [1/2] 正在打包 无控制台桌面 EXE...
rem 桌面版固定使用 Edge WebView2；排除 Anaconda/开发环境中可选的 Qt 后端，避免打入整套 Qt WebEngine。
set "PYINSTALLER_CONFIG_DIR=%~dp0build\pyinstaller-cache"
"%STUDY_WORKBENCH_PYTHON%" -m PyInstaller --noconfirm --clean --windowed --icon favicon.ico --add-data "templates;templates" --add-data "static;static" --add-data "favicon.ico;." --add-data "examples\demo-bank.json;question_banks" --add-data "LICENSE;." --hidden-import requests --hidden-import webview --hidden-import clr_loader --hidden-import pythonnet --exclude-module PyQt5 --exclude-module PyQt6 --exclude-module PySide2 --exclude-module PySide6 --exclude-module qtpy --onefile --name StudyWorkbench.Desktop.v1.3.1 desktop_app.py

if errorlevel 1 (
    echo.
    echo 桌面模式打包失败！请检查错误信息。
    pause
    exit /b 1
)

echo.
echo [2/2] 打包完成！
echo.
echo 生成文件:
echo   桌面原生模式: dist\StudyWorkbench.Desktop.v1.3.1.exe
echo.
echo 已内置示例题库：7 道题，覆盖单选、多选、判断、英语和匹配等题型。
echo       打开「题库管理」选择「示例题库」即可练习。
echo       也可通过「导入题库」加载自己的 JSON 文件。
echo       雨课堂真实核心已内置，无需额外下载或放置 yuketang-main 源码。
echo.
echo 桌面原生模式为无控制台窗口发布版，效果与“启动学习工作台(无黑框).vbs”一致。
echo 桌面原生模式需要系统安装 WebView2 Runtime（Win10/11 通常已安装）。
echo.
pause
