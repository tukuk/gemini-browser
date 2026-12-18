# Security Policy

## Supported Versions

| Version  | Supported                      |
| -------- | ------------------------------ |
| Latest   | ✅ When a release is published |
| < Latest | ❌ No (please upgrade)         |

Ruang is still in development and has no published release yet. Until then, build only from source you have reviewed.

---

## Reporting a Vulnerability

We take security seriously. If you discover a security vulnerability, please report it responsibly.

### 🔒 Private Disclosure (Preferred)

**Do NOT open a public issue for security vulnerabilities.**

Use [GitHub's private vulnerability reporting](https://github.com/tukuk/gemini-browser/security/advisories/new) if it is enabled for the repository. If private reporting is unavailable, contact the repository owner privately through GitHub before sharing technical details.

### What to Include

- **Description** of the vulnerability
- **Steps to reproduce** (proof of concept if possible)
- **Impact assessment** (what could an attacker do?)
- **Affected versions**
- **Any suggested fixes**

### Response Timeline

Response and remediation times depend on maintainer availability and issue severity. The project does not guarantee a response deadline; coordinate disclosure privately where possible.

---

## Security Architecture

Ruang follows Electron security best practices:

### ✅ What We Do

| Practice              | Implementation                                                                |
| --------------------- | ----------------------------------------------------------------------------- |
| **Context Isolation** | Enabled - renderer cannot access Node.js                                      |
| **Sandbox Mode**      | Enabled - process isolation enforced                                          |
| **Node Integration**  | Disabled in renderer                                                          |
| **Remote Module**     | Disabled                                                                      |
| **Web Security**      | Enabled                                                                       |
| **Network Policy**    | Remote app services use HTTPS; only loopback HTTP is allowed for previews     |
| **IPC Validation**    | Boundary-sensitive handlers validate senders and payloads                     |
| **Workspace access**  | Requires explicit folder selection; file access is scoped in main-process IPC |

### 🛡️ Automated Checks

We employ automated security scanning to ensure code quality and safety:

- **CodeQL**: All code changes are scanned for vulnerabilities using GitHub's CodeQL.
- **Dependency Auditing**: We regularly audit dependencies (`npm audit`) for known vulnerabilities.
- **Open Source**: Review the [repository workflows](https://github.com/tukuk/gemini-browser/actions).

### 🔒 Data Handling

For detailed information on how we handle data, please see our [**Privacy Policy**](./PRIVACY.md).

- **No telemetry** - Zero data collection or analytics
- **No app backend** - The app itself connects to Google services and GitHub Releases for update metadata
- **Local storage** - App settings and cookies remain on your machine
- **Encrypted cookies** - Standard Chromium encryption
- **Project workspace** - Only opens a folder after the user selects it; file edits are not uploaded by the workspace.

The coding workspace reads and writes regular UTF-8 text files up to 1 MB. It rejects traversal paths and symlink files and skips common generated folders. Scripts and terminal commands run only after the user starts them, with the user's OS permissions; they can access other files or make network requests, so only run trusted code. Preview URLs are limited to loopback HTTP and loaded in a sandboxed frame.

### ⚠️ Known Limitations

For the embedded Gemini experience, we inherit vulnerabilities in:

- The Gemini web application (Google's responsibility)
- Chromium/Electron (dependencies are updated during development)

---

## Scope

### In Scope

- Vulnerabilities in the Electron main process
- Vulnerabilities in our custom React frontend
- IPC security issues
- Local privilege escalation
- Data leakage through our code

### Out of Scope

- Vulnerabilities in `gemini.google.com` (report to Google)
- Vulnerabilities in Electron/Chromium (report upstream)
- Social engineering attacks
- Physical access attacks
- Issues requiring user to install malicious software

---

## Recognition

We appreciate security researchers who help keep Ruang safe. With your permission, we will acknowledge your contribution in the repository.

---

## Updates

This security policy may be updated from time to time. Check back for the latest version.

Last updated: December 2026
