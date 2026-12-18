# Ruang — A Private Desktop Workspace

> [!IMPORTANT]
> **Development in progress.** Release packages will be published after the project is ready.

<div align="center">

[![GitHub release](https://img.shields.io/github/v/release/tukuk/gemini-browser?style=flat-square)](https://github.com/tukuk/gemini-browser/releases)
[![GitHub last commit](https://img.shields.io/github/last-commit/tukuk/gemini-browser?style=flat-square)](https://github.com/tukuk/gemini-browser/commits/main)
[![Platform](<https://img.shields.io/badge/platform-Windows%20(x64%2C%20ARM64)%20%7C%20macOS%20%7C%20Linux-lightgrey?style=flat-square>)](https://github.com/tukuk/gemini-browser)
[![CodeQL](https://img.shields.io/badge/CodeQL-enabled-brightgreen?logo=github)](https://github.com/tukuk/gemini-browser/security/code-scanning)

</div>

> An independent browser workspace for Google Gemini and local code projects, with no telemetry.

<p align="center">
  <a href="#-feature-highlights">Feature Highlights</a> •
  <a href="#-installation">Installation</a> •
  <a href="#-privacy--security">Privacy</a> •
  <a href="#-whats-next">What's Next</a> •
  <a href="#-contributing">Contributing</a>
</p>

---

<div align="center">

<img src="public/icon.png" alt="Ruang logo" width="160" />

</div>

## ✨ Why Ruang

- **Desktop-native workflow**: Use Gemini in a dedicated app window instead of a browser tab.
- **Fast keyboard control**: Trigger Quick Chat, hide/restore the app, and stay in flow.
- **Trust-first defaults**: No telemetry, Google auth, and clear transparency/security docs.

## 🌟 Feature Highlights

- **Multi-tab conversations** — keep multiple chat contexts open and switch instantly.
- **Launch at startup** — optionally start with your system and open minimized.
- **Quick Chat** — summon a Spotlight-style prompt from anywhere with a global hotkey.
- **Peek and Hide** — hide to tray and restore instantly when you need it.
- **Response notifications** — get notified when Gemini finishes while the app is unfocused.
- **Always On Top** — keep Gemini visible above other windows when multitasking.
- **Projects & Tools panel** — open LiteRT, MediaPipe, Model Explorer, Google Antigravity, and the ChromeOS recovery guide directly from the Gemini view or the app menu.
- **Code Workspace** — browse, create, and edit project files with syntax highlighting and multiple open file tabs.
- **Project tasks** — run scripts declared in the selected project's `package.json`, see output, and stop a running task.
- **Project terminal** — run a command in the selected folder; interactive TTY programs are not supported.
- **Local preview** — preview HTTP servers on loopback addresses in a sandboxed frame.
- **Preview debugging** — open Chromium DevTools on demand for the local preview; they never open automatically.

Workspace access starts only after you select a folder. The editor handles regular UTF-8 text files up to 1 MB, and open tabs keep unsaved drafts while switching files. Project scripts and terminal commands run as your operating-system user; only run commands from projects you trust. They may access files outside the selected folder or use the network, depending on the command.

## 📥 Installation

Release packages are not published yet. To run Ruang from source:

```bash
npm install
npm start
```

## 🔒 Privacy & Security

Ruang has **no telemetry**. The app connects to Google for Gemini and GitHub Releases for update checks. User-started project tasks and terminal commands run with your permissions and may make their own network requests.
Authentication is handled by Google, and sessions are stored using Chromium's standard local mechanisms.
For full details, read the [Transparency Report](docs/TRANSPARENCY.md), [Privacy Policy](docs/PRIVACY.md), and [Security Policy](docs/SECURITY.md).

## ⌨️ Keyboard Shortcuts

- `Ctrl+Shift+Alt+Space` (`Cmd+Shift+Alt+Space` on macOS) — Toggle Quick Chat
- `Ctrl+Shift+Space` (`Cmd+Shift+Space` on macOS) — Peek and Hide (toggle app visibility)
- `Ctrl+P` (`Cmd+P` on macOS) — Print current page to PDF

> 💡 You can customize hotkeys in Settings.

## 🗺️ What's Next

- Add a dedicated IDE debugger and interactive terminal support.
- Improve preview-server lifecycle management and developer workflows.
- Continue improving browser-native quality and reliability across Windows, macOS, and Linux.

See detailed shipped history and planning in [docs/ROADMAP.md](docs/ROADMAP.md).

## 🤝 Contributing

Contributions are welcome. For setup, standards, and workflow expectations, see [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).

## ⚖️ Legal

This is an unofficial, open-source project and is **not** affiliated with Google LLC.
Ruang uses its own app name and logo; it does not represent or imply endorsement by Google.
**Gemini** and **Google** are registered trademarks of Google LLC.
Use this software at your own risk; it is provided "as is" without any warranty. See [docs/DISCLAIMER.md](docs/DISCLAIMER.md) for full terms, including user responsibility and warranty disclaimers.

## 📄 License

[MIT](LICENSE) © Ben Wendell
