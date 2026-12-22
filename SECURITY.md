# Security

MiniEmpireOS runs on your computer and talks to Claude Code. Please read the threat model in `docs/architecture.md` ("Security boundary") and `docs/owner-approval.md`.

Key points:

- The server binds to `127.0.0.1` and rejects non-local `Host` headers and cross-origin writes.
- Agents you create can be given shell access (`Bash`/`PowerShell`, or all tools). That is the same power as running commands yourself. Review prompts before you grant it, and treat imported bundles like code from the internet.
- Nothing from the dashboard runs as a command; the owner's messages reach the lead agent as text.
- An unsigned message from the dashboard is information, not approval. Register an owner key (WebAuthn) in Settings if you want approvals that processes on your machine cannot forge.

## Reporting a vulnerability

Please open a private security advisory on the repository (Security tab, "Report a vulnerability") instead of a public issue. Include steps to reproduce. We aim to answer within a week.
