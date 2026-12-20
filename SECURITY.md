# Security Policy

## Supported Versions

Meetify is in active `beta`. Security fixes land on the **latest** release only —
there are no long-term support branches yet. Always run the most recent version
(see [`version.txt`](version.txt) and [CHANGELOG.md](CHANGELOG.md)).

| Version | Supported |
| ------- | --------- |
| 2.3.x-beta (latest) | ✅ |
| < 2.3.0-beta | ❌ — please upgrade |

## Reporting a Vulnerability

**Please do not open public GitHub issues for security problems.**

A tour of the public code for reviewers is in [AUDIT.md](AUDIT.md). The same rules as below are on
<https://meetify.cc/legal/security.html>.

Report privately by email to **security@meetify.cc** with the subject
`SECURITY: Meetify`. Where possible include:

- A description of the issue and its impact.
- Steps to reproduce (a proof of concept is ideal).
- The affected version/commit and your environment.
- Any suggested remediation.

**What to expect:**
- Acknowledgement within **72 hours**.
- An initial assessment (accepted / needs-info / declined) within **7 days**.
- For accepted reports, a fix or mitigation plan, and credit in the release notes
  if you'd like it.

Please give us reasonable time to release a fix before any public disclosure
(coordinated disclosure).

**Money:** this is a small project with little money. For a serious finding we may thank you with a small
amount, decided case by case. Please do not count on it.

## Safe harbor

If you act in good faith and keep to the scope below, we will not take legal action against you or report
you for your research. If you come across data of another person, stop, do not keep or share it, and tell us.

## Security Measures in Place

- **Authentication** — JWT in `httpOnly` cookies (also accepted as
  `Authorization: Bearer`). Socket.IO connections **require a valid JWT** (an account token, or a guest token
  that works for one room).
- **Password storage** — user **and** conference passwords are bcrypt-hashed.
- **Account flows** — email verification and password reset; `resend-verification`
  is intentionally silent to avoid account enumeration.
- **Rate limiting** — HTTP endpoints (login, register, conference join/create,
  password reset) are rate-limited, with Cloudflare-aware real client-IP
  resolution (`CF-Connecting-IP`) to resist header spoofing.
- **Admin surface** — `/admin/` static files are protected by Nginx
  `auth_request`; admin APIs require `role = admin`.
- **Input handling** — server-side validation on API routes; client-side HTML
  escaping to mitigate XSS.
- **Destructive admin actions** (restoring or merging a backup) require typing a
  confirmation word.
- **SFU authentication** — the standalone media server accepts a connection only with a token that the main
  server signs for a person who is in the room; it is valid for 5 minutes.
- **Moderation log** — moderation and admin actions are recorded without IP addresses and deleted after 90 days.

## Known Limitations (by design / not yet implemented)

These are documented, not secrets:

- **Moderation state (kick/ban/co-host) is in-memory and session-scoped** — it is
  not persisted and resets when a room empties.
- **Peer-to-peer rooms show participants each other's IP address**, as every direct WebRTC connection does.
- **The Content-Security-Policy is in report-only mode.**
- **Group (SFU) calls route through a dedicated media relay**, so its address is
  visible to other participants via WebRTC ICE candidates — inherent to how
  TURN/SFU relays work, not specific to Meetify.

## Scope

In scope: the Meetify client (this repository) and the hosted service at meetify.cc, tested with your own
accounts and your own rooms.

Not allowed: entering, watching or changing other people's rooms or accounts; flooding or heavy automated
scanning; testing the mail server or other infrastructure; social engineering.

Out of scope: third-party dependencies (report upstream), and issues that require a pre-compromised host or
privileged local access.
