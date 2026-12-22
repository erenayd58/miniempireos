# Verifying owner approval (WebAuthn / a platform authenticator such as Windows Hello or Touch ID)

Goal: approvals given from the UI can be verified reliably, so routine work does not need a trip back to the terminal and no security check has to be loosened.

## Threat
Any process running on this computer (including an agent with shell access) can write to the UI API without sending an `Origin`, or write directly to the database, and look like the owner. `origin='ui'` is not proof.

## Design
- Registration: "Register the owner key" on the Settings screen. WebAuthn in the browser (platform authenticator, `userVerification: required`), ES256, rpId `localhost` (the UI is opened at `http://localhost:4317`; an IP address cannot be an rpId).
- The public key is kept in `company/owner-key.json`. If a key is already registered, the API does not overwrite it; renewing requires removing the file by hand. The fingerprint (SHA-256, first 16 hex digits) is shown in Settings.
- Signature: for a message and for a decision answer, challenge = SHA-256(JSON [kind, target id, text/choice, note, nonce, time]). The nonce is single-use, valid for 5 minutes, and issued by the server.
- Verification happens in two places: the server (when accepting) and the delivering hook (`wake`, `context`): the signature in the event is re-verified with the public key. The hook output labels every message "SIGNED (fingerprint)" or "UNSIGNED". No dependency is added: `node:crypto`.
- An unsigned message is not blocked; it counts as information and a reversible work request, not as approval.

## Lead rule
- A signed approval opens approval gates for reversible work such as office, code and design changes.
- These still require the terminal: spending money, publishing, pushing to GitHub, messaging outside people, deletion, and changes to personal settings and permissions.
- The key fingerprint is compared with the owner once in the terminal at first registration and written to the lead's persistent memory; a mismatch counts as unsigned.

## Remaining risk
A malicious process with shell access on the same Windows account can modify the verifier code or the hooks. This mechanism prevents fake messages and fake approvals, not a compromised machine. Besides the terminal, Claude Code Remote Control can also serve as a built-in verified channel.

## Implementation details
- Code: `core/approval-payload.ts` (the signed content; shared by browser and server), `core/approval.ts` (verification and label), `web/src/data/approval.ts` (WebAuthn).
- For a decision, the target id has the form `Q-n#<question digest>`: the first 32 hex digits of the SHA-256 of the title, context and options. If the question changes after signing, the signature no longer matches. For a message, the target id is the project id.
- An invalid signature is rejected; it does not fall back to unsigned. Nonces are held in memory; if the server restarts, signing is requested again. Text that masking would alter cannot be signed.
- The hook rejects a second delivery using the `data/imzali-teslim.log` ledger and earlier events. The signature time is also shown at delivery.
- Message text is given quoted on a single line; only a label at line start counts. "SIGNED" phrases in `brief` and in task texts are not proof.
- `STUDIO_OWNER_KEY` changes the location of the key file (experiments and tests only).
- `ask close <id> --text`: the lead closes an open question (including ones the team opened) without an answer through an `inbox.closed` event; no owner answer or message is produced, and the inbox and UI show "closed by the lead".
- The signing origin must be exactly `http://localhost:${STUDIO_PORT ?? 4317}` (server and hook). Signing is not possible from the Vite development address.
- Every line of the status summary is prefixed with `| `; ids in an unexpected form are quoted.
