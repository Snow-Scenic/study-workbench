# 发布清单

## 1. 提交到 Git 的内容

通过 Git 推送源码，不要上传整个工作目录的压缩包。提交前先执行 `git status --short` 和 `git diff --cached --stat`，确认没有混入本地数据。

需要保留：根目录 Python 源码、`requirements.txt`、`static/`、`templates/`、`favicon.ico`、启动脚本、`build.bat`、`tests/`、`examples/demo-bank.json`、README、`CHANGELOG.md`、`LICENSE`、`docs/`。

以下内容只留在本机，已由 `.gitignore` 排除：

- `study_workbench_data.json`（课程参数、进度和可选的登录凭据）
- `question_banks/`（用户导入的题库）
- `temp/`、`*.har`、`*.log`（诊断脚本、抓包和日志）
- `desktop-python.txt`、`.window_state.json`、`.env`
- `.venv/`、`build/`、`dist/`、`StudyWorkbench.*.spec`

## 2. Release 附件

只上传 **`dist\StudyWorkbench.Desktop.v1.3.2.exe`**；`SHA256SUMS.txt` 可选。

- 无需安装 Python，也不需要源码或 `desktop-python.txt`。
- 需要 Microsoft Edge WebView2 Runtime。
- 内置公开的示例题库（7 道题，覆盖 6 种题型）和雨课堂客户端。
- 首次运行会在 EXE 同目录生成 `study_workbench_data.json`；导入的题库保存在 `question_banks\`。这两项都是用户本地数据，不要作为附件上传。
- 默认不保存认证字段。勾选「记住登录凭据」后，凭据会明文写入 `study_workbench_data.json`，不要分享该文件。

## 3. 构建

在项目根目录执行：

```powershell
python -m pip install pyinstaller
build.bat
```

`build.bat` 按 `STUDY_WORKBENCH_PYTHON` → `desktop-python.txt` → `.venv\Scripts\python.exe` → PATH 选择解释器，并排除可选的 Qt 后端。

打包只包含以下公开资源，`tests/test_packaging_contracts.py` 会检查这份白名单：

- `templates/`
- `static/`
- `favicon.ico`
- `examples/demo-bank.json`（作为内置示例题库）
- `LICENSE`

`study_workbench_data.json`、实际的 `question_banks/`、`temp/`、`.har`、日志和 `.env` 不得进入安装包。

## 4. 发布前检查

1. 把 EXE 复制到一个新的可写目录，确认能正常打开窗口，没有缺失 DLL 或模块的提示；同时确认没有命令行黑框。
2. 确认 WebView2 环境正常。不需要在仓库目录内运行 EXE。
3. 检查打包清单里 `question_banks` 只有 `demo-bank.json`，并且没有状态文件、日志或凭据。
4. 计算校验值并写入 Release 说明：

```powershell
Get-FileHash .\dist\StudyWorkbench.Desktop.v1.3.2.exe -Algorithm SHA256
```

当前 v1.3.2 的 SHA256：

```text
7CF0FF209BDEA539E1558B5880CF900F56FDD58628D6B9D6E8B334E1B9CBDF64
```

## 5. 发布

- 为版本新建标签（如 `v1.3.2`），不要移动已公开的旧标签。
- 在 GitHub Releases 中上传 EXE 和可选的 `SHA256SUMS.txt`。
- Release 说明保持简短，写清下载方式、主要更新和 SHA256 即可。

未签名的 EXE 可能触发 SmartScreen 提示。请在发布说明中提醒用户核对来源和校验值。
