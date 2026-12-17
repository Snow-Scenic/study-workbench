# 学习工作台 · Study Workbench

**简体中文** · [English](README.en.md)

一个面向 Windows 的本地学习工具，包含题库练习、错题复习、数据统计和雨课堂课程控制台。题库、进度和设置默认保存在本机。

> 当前为首次公开预览版，功能和界面可能继续调整。

![雨课堂课程控制台](docs/screenshots/yuketang-config.png)

## 功能

- **题库练习**：支持单选、多选、判断、英语单选和匹配题，提供解析和键盘作答。
- **错题复习**：记录错题次数，按范围筛选；连续答对后自动移出。
- **数据统计**：查看覆盖率、正确率、题型掌握度和错题分布。
- **雨课堂课程控制台**：分析课程章节、查看任务列表并执行视频和图文任务，支持长江雨课堂和南京农业大学雨课堂，内置离线演示模式。

## 下载与运行

从 [Releases](../../releases) 下载 `StudyWorkbench.Desktop.v1.3.2.exe`，放到可写的单独目录后双击运行。

- 不需要安装 Python；系统需要 Microsoft Edge WebView2 Runtime（Windows 10/11 通常已自带）。
- 首次启动会在 EXE 同目录创建 `study_workbench_data.json`，导入的题库保存在同目录 `question_banks\`。
- EXE 未签名，Windows 可能显示 SmartScreen 提示。

## 使用说明

### 题库练习

打开「题库管理」，选择内置的「示例题库」，或点击「导入题库」加载 UTF-8 JSON 文件。示例格式见 [`examples/demo-bank.json`](examples/demo-bank.json)。

支持的题型：`single`、`multi`、`judge`、`TF`、`en_single`、`matching`。题目 `id` 需在题库内唯一；可选字段 `analysis`、`memo`、`q_trans` 分别用于解析、速记和翻译。

### 雨课堂课程控制台

1. 打开「课程控制台」，选择账号对应的平台。
2. 按页面提示填写课堂 ID、SIGN，以及 Cookie 中的 `csrftoken`、`sessionid`、`uv_id`。
3. 点击「分析课程结构」，确认任务后开始执行。进度和日志会显示在控制台内。

默认运行参数为 3 路并发、2x 倍速、5 秒心跳，可在「高级运行参数」中调整。`demo*`、`111`、`test`、`000` 等课堂 ID 只运行离线演示。

课程控制台的请求逻辑参考 [Gary-666/yuketang](https://github.com/Gary-666/yuketang)，相关客户端代码已包含在本项目中。

## 数据与隐私

- 默认不保存 Cookie、会话 ID 等认证字段，仅在当前运行中使用。
- 勾选「记住登录凭据」后，认证字段会以明文写入 `study_workbench_data.json`。建议只在个人电脑上开启，并且不要提交、分享或上传该文件。
- `study_workbench_data.json`、`question_banks/`、`temp/`、`*.har` 和日志均已由 `.gitignore` 排除；发布用的 EXE 只包含公开界面资源和 `examples/demo-bank.json` 示例题库。
- 认证信息只会发送到所选的雨课堂平台。请只操作自己有权访问的课程；在 Issue、日志或截图中不要包含 Cookie、会话 ID 或课程信息。

## 从源码运行

```powershell
python -m pip install -r requirements.txt
run_desktop.bat
```

也可以双击 [启动学习工作台(无黑框).vbs](启动学习工作台(无黑框).vbs)。启动器按 `STUDY_WORKBENCH_PYTHON` → `desktop-python.txt` → `.venv\Scripts\python.exe` → PATH 的顺序选择 Python；使用 `run_desktop.bat --check` 可以只检查解释器和依赖。

## 构建发布版

```powershell
python -m pip install pyinstaller
build.bat
```

产物为 `dist\StudyWorkbench.Desktop.v1.3.2.exe`。发布前请按 [Release 清单](docs/RELEASE.md) 在独立可写目录中验证。

## 项目结构

```text
├── desktop_app.py          # Windows 桌面入口（pywebview + WebView2）
├── server.py               # 本地 HTTP 服务与 API
├── portable_state.py       # EXE 同目录的便携数据读写
├── yuketang_core.py        # 课程任务状态与演示核心
├── yuketang_adapter.py     # 平台适配层
├── yuketang_native.py      # 内置课程 HTTP 客户端
├── templates/              # 题库工作台与课程控制台页面
├── static/                 # 样式与前端交互脚本
├── examples/               # 公开示例题库
├── tests/                  # 回归测试
└── docs/                   # 截图与 Release 说明
```

## 说明

本项目使用 AI 辅助开发。虽然包含自动化测试，不同 Windows、WebView2 和网络环境下仍可能出现兼容问题。反馈问题时，请在 [Issues](../../issues) 中说明复现步骤、应用版本和系统版本，并附上脱敏截图。

## 许可证

本项目基于 [MIT License](LICENSE) 发布。导入的题库、课程资料和账号数据由使用者自行负责来源与权限。
