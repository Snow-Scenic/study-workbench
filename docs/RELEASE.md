# GitHub 源码与 Windows Release 发布清单

## 1. 上传 GitHub 的内容

通过 Git 推送源码，不要把整个工作目录直接压缩上传。

| 保留内容 | 用途 |
| --- | --- |
| 根目录 Python 文件、`requirements.txt` | 应用入口、服务与课程适配模块 |
| `static/`、`templates/`、`favicon.ico` | 运行时必需的界面资源 |
| `run_desktop.bat`、两个中文启动器、`build.bat` | 源码启动与构建 |
| `tests/` | 回归测试，不要因“精简核心”而删除 |
| `examples/demo-bank.json` | 可公开的格式演示，不是用户题库 |
| README、中英文说明、`CHANGELOG.md`、`LICENSE`、`docs/` | 使用说明、许可证、截图与发布清单 |

以下内容只留在本机，由 `.gitignore` 排除：`question_banks/`、`study_workbench_data.json`（含课堂参数与可选凭据）、`desktop-python.txt`、`.window_state.json`、`temp/`（诊断脚本、抓包与临时截图）、虚拟环境、`.env`、日志、缓存、编辑器设置、`design-output/`、`build/`、`dist/`。

忽略规则不会移除已跟踪文件。提交前执行 `git status --short`、`git diff --cached --stat`，并确认没有用户题库、Cookie、课程凭据或本机绝对路径。截图也需要人工确认无敏感内容。

## 2. 推荐 Release 附件

只上传 **`dist\StudyWorkbench.Desktop.v1.3.1.exe`** 即可。

- 原生桌面窗口，无命令行黑框，效果类似“启动学习工作台(无黑框).vbs”。“无窗口”在此指无控制台，不是后台无界面运行。
- 用户无需安装 Python，也不需要源码、VBS 或 `desktop-python.txt`。
- 需要 Windows 的 Microsoft Edge WebView2 Runtime；缺失时请安装微软官方运行时。
- 内置公开示例题库，7 道题覆盖全部 6 种题型；雨课堂真实核心已内嵌。
- 首次运行会在 EXE 同目录生成 `study_workbench_data.json`，存放题库选择、练习历史、偏好和课程运行参数；导入题库保存在同目录 `question_banks\`。两者都属于用户本地数据，不应作为 Release 附件上传。
- Cookie/会话值默认不保存。用户手动勾选「记住登录凭据」后，凭据会明文写入 `study_workbench_data.json`；发布者和用户均不应分享、提交或上传该文件。

## 3. 使用同一个 Python 安装依赖并构建

在 Windows 项目根目录打开 PowerShell。选择干净的构建环境，不要混用 PATH 中另一个 Python 的 PyInstaller：

```powershell
python -m venv .venv
$python = '.\.venv\Scripts\python.exe'
& $python -m pip install -r requirements.txt
& $python -m pip install pyinstaller
& $python -m PyInstaller --noconfirm --clean --windowed --onefile --name StudyWorkbench.Desktop.v1.3.1 --icon favicon.ico --add-data 'templates;templates' --add-data 'static;static' --add-data 'favicon.ico;.' --add-data 'examples\demo-bank.json;question_banks' --add-data 'LICENSE;.' --hidden-import requests --hidden-import webview --hidden-import clr_loader --hidden-import pythonnet --exclude-module PyQt5 --exclude-module PyQt6 --exclude-module PySide2 --exclude-module PySide6 --exclude-module qtpy desktop_app.py
```

也可以将 `$python` 设为已安装桌面依赖的解释器完整路径。关键是安装与构建均使用 `& $python -m ...`。源码启动器支持在 `desktop-python.txt` 第一行填入该路径（不带引号）；这个文件只用于本机，不要提交。

`build.bat` 按 `STUDY_WORKBENCH_PYTHON` → `desktop-python.txt` → `.venv\Scripts\python.exe` → PATH 的顺序选择 Python，并通过该解释器调用 PyInstaller。桌面版使用 Edge WebView2，构建命令会排除可选 Qt 后端。

## 4. 独立验证后再上传

源码窗口成功不等于打包 EXE 成功。本次整理不代表二进制已构建或验收。

1. 将生成的桌面 EXE 复制到一个独立、可写的空文件夹，不能依赖仓库旁边的文件。
2. 双击：确认只有应用窗口，没有命令行黑框，也没有 DLL/模块缺失弹窗。
3. 在「题库管理」中直接选择内置「示例题库」，验证 7 道题的加载、答题、统计、关闭和再次打开；确认 EXE 同目录生成 `study_workbench_data.json`，且历史记录可恢复。另行导入 JSON 时，确认副本保存在同目录 `question_banks\`。
4. 检查目标 Windows 架构与 WebView2 环境；不要直接在压缩包内运行。
5. 确认附件不包含测试时生成的题库、窗口状态、日志或任何凭据。
6. 可执行 `Get-FileHash .\dist\StudyWorkbench.Desktop.v1.3.1.exe -Algorithm SHA256`，把校验值放入 Release 说明。

未签名 EXE 可能触发 SmartScreen。应先核对下载来源与校验值，再决定是否运行，不要关闭系统安全防护。

## 5. 提交、标签与 GitHub Release

现有本地 `v1.3.0` 标签指向之前的存档提交。本轮改动对应 `v1.3.1`，发布前请在最终提交上新建 `v1.3.1` 标签，不要移动已公开的旧标签。

先审阅并提交源码，再推送所需分支与版本标签。在 GitHub 的 Releases 页面选择对应标签，添加桌面 EXE 附件；EXE 不要提交进 Git 历史。GitHub 会自动提供该标签的源码压缩包。

建议 Release 文案（完成独立验证后使用）：

```text
Study Workbench v1.3.1 · Windows 桌面版

下载 StudyWorkbench.Desktop.v1.3.1.exe，放在可写目录运行。
仅显示学习工作台窗口，无命令行黑框；无需安装 Python。
需要 Microsoft Edge WebView2 Runtime。
已内置示例题库，7 道题覆盖 6 种题型，可直接练习或自行导入 JSON。
真实课程功能已内嵌；认证字段仅用于当前内存会话。

本版修复：
· 雨课堂心跳事件类型错误导致平台观看时长为 0（周期事件必须为 et="heartbeat"）
· 完成状态改为以平台回读为准，未记账时明确失败，不再本地判定 100%
· 续播改用平台「第一个未观看点」，避免播放头停在片尾时秒结束
· 进度百分比可被平台真值纠正，暂停/续跑不再挂旧数字
· 控制台进度分项显示「完成 / 跳过 / 失败」
· 修复窗口缩小时顶栏与侧栏标题被滚出可视区、窗口无法拖动

SHA256: 7F1E504822A64B9BE0AE192A431C0ADF05211C8F2704FA68062138879DD1FBB2
```
