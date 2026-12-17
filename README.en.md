# Study Workbench

[简体中文](README.md) · **English**

A local Windows study tool with question-bank practice, mistake review, statistics, and a Yuketang course console. Question banks, progress, and settings are stored on your computer by default.

> This is the first public preview. Features and interface may still change.

![Yuketang course console configuration](docs/screenshots/yuketang-config.png)

## Features

- **Question practice**: single-choice, multiple-choice, true/false, English single-choice, and matching questions, with explanations and keyboard input.
- **Mistake review**: saves incorrect answers locally, lets you review by range, and removes a question after a run of correct answers.
- **Statistics**: shows coverage, accuracy, mastery by question type, and mistake distribution.
- **Yuketang course console**: analyzes course chapters, lists tasks, and runs video and reading tasks. Supports Changjiang Yuketang and Nanjing Agricultural University Yuketang, with an offline demo mode.

## Download and run

Download `StudyWorkbench.Desktop.v1.3.2.exe` from [Releases](../../releases), place it in a separate writable folder, and run it.

- Python is not required. Microsoft Edge WebView2 Runtime is needed (Windows 10/11 usually includes it).
- On first launch it creates `study_workbench_data.json` beside the EXE. Imported question banks are saved in `question_banks\` in the same folder.
- The EXE is unsigned, so Windows may show a SmartScreen prompt.

## Usage

### Question practice

Open **Question Bank**, select the built-in sample bank, or click **Import** to load a UTF-8 JSON file. See [`examples/demo-bank.json`](examples/demo-bank.json) for the format.

Supported question types: `single`, `multi`, `judge`, `TF`, `en_single`, and `matching`. Question `id` values must be unique within a bank. Optional fields `analysis`, `memo`, and `q_trans` hold the explanation, short note, and translation.

### Yuketang course console

1. Open **Course Console** and choose the platform for your account.
2. Enter the classroom ID, SIGN, and the `csrftoken`, `sessionid`, and `uv_id` values from your browser cookies.
3. Click **Analyze course structure**, review the detected tasks, then start execution. Progress and logs appear in the console.

Default run settings are 3 concurrent workers, 2x playback speed, and a 5-second heartbeat. You can change them under advanced run parameters. Classroom IDs such as `demo*`, `111`, `test`, and `000` only run the offline demo.

The course console is based on the request logic of [Gary-666/yuketang](https://github.com/Gary-666/yuketang). The client code is included in this project.

## Data and privacy

- Cookies, session IDs, and other authentication fields are not saved by default; they are used only during the current run.
- If you tick **Remember sign-in credentials**, the authentication fields are written in plain text to `study_workbench_data.json`. Use this only on a personal computer, and do not commit, share, or upload that file.
- `study_workbench_data.json`, `question_banks/`, `temp/`, `*.har`, and logs are excluded by `.gitignore`. The release EXE includes only public interface assets and the `examples/demo-bank.json` sample bank.
- Authentication fields are sent only to the selected Yuketang platform. Only use courses you are allowed to access, and keep cookies, session IDs, and course information out of issues, logs, and screenshots.

## Run from source

```powershell
python -m pip install -r requirements.txt
.\run_desktop.bat
```

You can also run [启动学习工作台(无黑框).vbs](启动学习工作台(无黑框).vbs). The launcher picks Python in this order: `STUDY_WORKBENCH_PYTHON` → `desktop-python.txt` → `.venv\Scripts\python.exe` → PATH. `run_desktop.bat --check` only checks the interpreter and dependencies.

## Build a release EXE

```powershell
python -m pip install pyinstaller
.\build.bat
```

The output is `dist\StudyWorkbench.Desktop.v1.3.2.exe`. Before publishing, verify it in a separate writable folder as described in the [release checklist](docs/RELEASE.md).

## Project layout

```text
├── desktop_app.py          # Windows desktop entry (pywebview + WebView2)
├── server.py               # Local HTTP server and API
├── portable_state.py       # Local state beside the EXE
├── yuketang_core.py        # Task state and demo core
├── yuketang_adapter.py     # Course platform adapter
├── yuketang_native.py      # Built-in course HTTP client
├── templates/              # Workbench and course console pages
├── static/                 # Styles and browser scripts
├── examples/               # Public sample question bank
├── tests/                  # Automated tests
└── docs/                   # Screenshots and release notes
```

## Notes

This project was developed with AI assistance. Automated tests are included, but compatibility issues may still occur across Windows, WebView2, and network environments. When reporting a problem, describe the steps to reproduce it, the application version, and the Windows version in [Issues](../../issues), with a screenshot that contains no private information.

## License

Released under the [MIT License](LICENSE). You are responsible for the source and permissions of any imported question banks, course materials, and account data.
