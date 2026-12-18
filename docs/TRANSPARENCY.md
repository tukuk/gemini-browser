# Ruang Transparency Report

This document describes Ruang's current behavior and limitations. Ruang is an independent project and is not affiliated with Google; the original upstream application code remains under its existing MIT license and attribution.

## Identity and provenance

Ruang is the app name and original icon used by this repository. This statement does not claim that a trademark search or legal clearance has been completed. **Google** and **Gemini** are Google LLC trademarks; Ruang is not a Google product.

## Network activity

Ruang does not operate a backend and does not send telemetry or analytics. The app itself uses:

| Destination                                                             | Purpose                                                                         |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Google domains, including `gemini.google.com` and `accounts.google.com` | Gemini and Google authentication, loaded directly in Chromium.                  |
| `api.github.com` and GitHub release assets                              | Update metadata and, when updates are enabled and available, release downloads. |

Commands explicitly started by a user in the workspace are separate local processes. They run with the user's operating-system permissions and can access files outside the selected folder or make network requests; those requests are not controlled by Ruang's own network policy.

## Navigation and preview boundaries

- Gemini navigation and Google sign-in are handled by the main process; unrelated links are opened externally rather than embedded as Gemini content.
- Header stripping is limited to `gemini.google.com`.
- Local preview accepts HTTP URLs on `localhost`, `127.0.0.1`, or `::1` only. Its iframe does not receive same-origin or top-level navigation privileges.
- The workspace does not sandbox user-started scripts or terminal commands. Only run code you trust.

See the [security policy](SECURITY.md) and [architecture guide](ARCHITECTURE.md) for implementation details.

## Local data and privacy

Google authentication cookies, app preferences, window state, and logs remain in the operating-system app data directory. For compatibility, Ruang retains prior app-data paths, including an existing `~/.config/gemini-desktop` profile on Linux. Workspace files are read only after you select a folder and are not uploaded by the editor itself.

## Releases and verification

Ruang is in development and has no packaged release yet. Do not rely on old upstream download links, signing claims, checksums, or screenshots as evidence for a Ruang release. Before distributing installers, this report must be updated with verified platform-specific signing and checksum instructions.

Review the source at [tukuk/gemini-browser](https://github.com/tukuk/gemini-browser). Report security issues through the repository's [private vulnerability reporting](https://github.com/tukuk/gemini-browser/security/advisories/new) when available; do not post exploit details publicly.
