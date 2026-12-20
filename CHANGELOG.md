# Changelog

All notable changes to Meetify are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project aims to follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html)
(while in `beta`, breaking changes may still land in minor releases).

The current version lives in [`version.txt`](version.txt) and is passed to the
containers as `APP_VERSION` by `make up`.

## [Unreleased]

## [2.3.0-beta] — 2026-12-21

"Ready for strangers": report and block, data that deletes itself, a cap on Group calls, a tour for reviewers, and Russian on every public page.

### Added
- **Report a person or a room** from inside the call, also as a guest. The report holds only what you choose to
  send (category, text, and if you wish the last chat lines and one picture). Deleted after 90 days. No IPs.
- **Remove and block**: a host can keep a person with an account out of all their rooms; unblock in the profile.
- **Admin, Reports tab**: review reports, suspend an account (7 or 30 days, or with no end), close or reopen a
  room, turn off guests. Nothing happens automatically. Optional mail about new reports, without any content.
- A public page, **Safety and abuse** (`/legal/safety.html`, English and Russian).
- **Data that deletes itself**: a daily cleanup removes rooms, memberships, tickets, feedback and accounts that
  nobody uses, and regular backups older than 30 days. For this it stores only the month of the last use.
  The periods are on **What we keep and for how long** (`/legal/retention.html`, English and Russian).
- **For reviewers**: a tour of the public code (`AUDIT.md`) and a page with the rules for security reports
  (`/legal/security.html`, English and Russian), with answer times and a safe-harbor promise.
- **A cap on Group calls**: all Group rooms together hold at most 40 people in 8 rooms (admin setting). Above
  that, a person is asked to try again or to use a small room. Running calls are not touched.
- The host is warned before an unused room is removed and can keep it. "Delete my history now" in the profile.
- **Russian everywhere**: room list and creation, profile, support, feedback, donate, privacy and terms (with a
  note that the English text prevails), `/verify/`, error pages, the unsubscribe page. The admin panel stays
  English.
- **Mails in your language**: verification, password reset and the account warning go out in Russian or English
  (`users.locale`, set from the site at sign-up and sign-in).

### Changed
- The room page's code is split into readable files (`Conf/js/room/`, `styles/room.css`), with no change in
  behaviour and no inline handlers left on the page.

### Fixed
- Terms of Service said every call is peer-to-peer and passes no server. It now says what is true for Group
  rooms and for chat.
- Automatic error reports no longer include the token of a password-reset or email link.
- A person the host removed or blocked can still report that room for 30 minutes.
- Backups split large tables into smaller statements, so a backup with report pictures can be restored.
- After a backup merge, the cleanup now really runs. It waits until the merge or restore has finished.
- The cleanup no longer deletes the account of somebody whose room has people in it right now.
- A room with an end date still ahead is removed after 12 unused months like any other room, and its
  host sees the warning before that.
- In Russian: the "rooms removed from your history" message, form errors when creating a room, and
  the question before deleting a ticket.

## [2.2.0-beta] — 2026-11-18

"Get in fast": short links, guests, a lobby, a waiting room, and a page that lets anyone check the code they get.

### Added
- **Verify what you get.** A new page, `/verify/`, downloads every file of the site in your browser,
  computes its SHA-256 and compares it with the list published with the release. The list's own hash
  is in the release notes, and `tools/verify-live.js` does the same check from a terminal.
- **Short invite links.** Every room has a random code; the link looks like `/r/abc-defg-hij`
  and works for unlisted rooms too. "Copy link" in the room and in the list now copies it.
  Old `conf_join.html?id=N` links keep working.
- **Guest join.** A host can let guests into a room (off by default, a switch on the create and edit
  forms). A guest opens the invite link, types a name and is in the call, with no account and no email.
  Guests are shown as "(guest)", cannot moderate, count towards the room limit, and nothing about
  them is saved.
- **Start a call now.** One click on the conference list creates an unlisted peer-to-peer room and opens it.
- **Lobby before you join.** Camera preview, microphone level, camera, microphone and speaker choice,
  and "join muted". Nothing is sent until you press "Join now". Devices can also be switched during the call.
- **Waiting room and room lock.** With the waiting room on, people wait outside until the host or a
  co-host lets them in (one by one or all at once) or turns them away. The room can be locked once
  everyone is in.
- **Local recording.** The host and co-hosts (and members, if the host allows it) can record the call in
  their own browser. The file is saved on their device, never by us, and everybody in the call sees the
  REC mark while it runs.
- **Room interaction.** The person speaking is highlighted, hands can be raised, six reactions,
  keyboard shortcuts (press `?`), and hold Space to talk while muted.
- **Russian.** The landing, sign-in pages, join page and the whole room are available in Russian, with a
  language switch. More pages follow.
- **Install on your phone.** Meetify can be installed as an app; the screen stays on during a call,
  picture-in-picture, and a front/back camera switch. There is no service worker, so nothing can go stale.

### Changed
- **Calls survive a short network drop.** If your connection drops, your place is kept for a few seconds
  and you come back without the others seeing you leave. A page reload brings you back into the room.

### Security
- Unlisted rooms are now really invite-only: joining needs the invite code (or the room password).
- The room list no longer shows other people's unlisted rooms, and room details no longer contain the
  room password's hash.
- Invite codes are kept out of the logs, including the error log.
- Passwords need at least 8 characters everywhere, including password change and reset.
- Names are cleaned before they are shown, every HTML helper escapes quotes, and the room and the admin
  panel no longer build click handlers from names.
- A security policy is sent in report-only mode, plus a permissions policy; admin pages have their
  security headers back. A `security.txt` tells researchers how to reach us.

### Fixed
- Joining a room through a link no longer depends on the current page address.
- A reload no longer locks a member out of an unlisted room.
- Two people joining at nearly the same moment now connect to each other.

## [2.1.0-beta] — 2026-11-09

### Added
- **Screen share next to your camera.** Sharing no longer replaces the webcam: the screen is
  a separate tile, spotlighted for viewers, while cameras stay in a strip. People who join
  during a share see it right away, and a camera that is off shows an avatar instead of a black frame.
- **Room layout that fills the window.** The tile grid adapts to the number of participants
  on desktop, phones and landscape, with a side strip for cameras on wide screens.
- **Audit log** (admin → Audit log). Records administrator actions, room moderation
  (kick, mute, chat ban, co-host changes), sign-ins and password changes: who, what, on what, when.
  No IP addresses, device data or message content are stored; entries are deleted after 90 days.

### Fixed
- Group calls: video tiles now appear (the client no longer calls a method that does not exist,
  and subscribes to new streams before asking for the existing ones).
- Direct calls: everybody saw only themselves; each connection is now created once and early
  network candidates are queued.
- Phones: mobile layout of the top bar, search box and action buttons, the small logo,
  touch-sized controls and the cookie banner.

### Security
- Every real-time (Socket.IO) event is now rate-limited per connection, with tighter limits for
  moderation and signaling; a connection that keeps flooding is disconnected.
- Dependencies updated: no known vulnerabilities in production packages at release time except
  one moderate (`minimatch` via the backup archiver).
- Calls use only our own STUN/TURN servers when they are configured; malformed server
  addresses are filtered out so they can no longer break a call.

## [2.0.0-beta] — 2026-10-18

### Added
- **Redesign.** New visual system across every page: landing, sign-in, rooms, profile,
  support, donate, legal and admin, with matching light and dark themes.
- **Feedback page.** Anonymous, no account needed; an email is only kept if you add
  one to get a reply. Reviewed in a new Feedback tab in the admin panel.
- **Connection security panel.** Click the P2P/Group or Live badge in a room to see
  the encryption in use and a security code per connection. Both people see the same
  code, so reading it aloud confirms nobody tampered with the call. Group calls state
  plainly that media passes through the media server.
- **Copy link** on every conference in the list, and the room now matches the landing look.
- **Invite links.** A button in the room copies a link to the join page. If the person
  is signed out they are sent to sign in (or register) and land back on the invite.
  The link never contains the room password.

### Security
- Joining a room now requires the same access as the join page (host or someone who
  has joined with the password); a room can no longer be entered directly.
- Moderation hardening: co-hosts can no longer remove, mute or ban the host or other
  co-hosts, and moderator actions only apply to the room you are in.
- Chat, media state and call signaling are limited to your own room; chat messages
  are size-limited and rate-limited.
- No client IP addresses are written to server logs, matching the privacy policy.
- The public error-report endpoint is rate-limited and size-capped.
- Avatar uploads are checked by their real file signature, and uploaded files are
  served so that they can never run as a page.
- Participant lists no longer expose other users' email addresses.

## [1.5.0-beta] — 2026-10-05

### Added
- **Admin — Email tab.** Send an email to all verified users who have not
  unsubscribed, with a `{{name}}` placeholder, a live preview, a test send to yourself
  and a campaign history (sent / failed counts, who sent it).
- **One-click unsubscribe.** Every broadcast carries an unsubscribe link that opens a
  public page (`/email/unsubscribe.html`) where the choice can be undone. Account
  emails (verification, password reset) are never affected.
- **Admin — Backup tab.** Download any stored backup, upload a ZIP (with progress),
  and restore it. Restoring replaces the current data, saves a safety copy first and
  asks for a typed `RESTORE` confirmation.
- **Backup merge.** Instead of replacing everything, a backup can be merged into the
  current data: only what is missing is added, a preview shows what would change before
  anything is written, and an optional "backup wins" mode overwrites matching records.
  Asks for a typed `MERGE` confirmation.

### Changed
- **Emails** use a shared branded template with a configurable From name and Reply-To.
- **Privacy policy** now mentions occasional service emails and the unsubscribe link.

### Fixed
- Uploading a large backup ZIP failed with `413` (Nginx default 1 MB body limit).
- `/admin/` returned `403` because Nginx had no index file for the directory.

### Security
- Hardened the account-recovery flow and abuse protection.
- Required secrets in the deployment configuration no longer have built-in fallbacks.

## [1.4.0-beta] — 2026-06-27

### Added
- **Standalone SFU server.** mediasoup extracted to a dedicated
  Node.js process that can be deployed on a separate VPS. The main backend proxies
  signaling to the SFU over HTTP authenticated by `SFU_SHARED_SECRET`; RTP media
  flows directly between clients and the SFU on ports 40000–40059, eliminating the
  server-transit bottleneck for group calls.
- **Admin — Error Logs tab** (`admin/admin-logs.js`). Separate JS module (not
  inlined in `admin.js`) with five stat cards (total / errors / warnings / info /
  last event), per-type breakdown bars, a 14-day sparkline chart, a top-15
  recurring errors table, and a filterable full error list (by severity, type,
  date). Click any row to open a full-detail modal with timestamp, stack trace, URL,
  browser, user ID and session ID. Backed by the existing `/api/logs/*` endpoints.
- **System status strip** on the landing page. Compact bar between the features
  section and footer, linking to `health.meetify.cc` with a pulsing green dot,
  "System Status" label, monospace URL and an arrow icon. Also added as a footer
  link.

### Changed
- **Admin panel modularised.** `admin-logs.js` is the first module split out of
  `admin.js` (which had grown to ~1 300 lines). The split keeps tab logic isolated
  and sets the pattern for future tabs.

### Fixed
- **Raw JSON rendered as DOM content in Error Logs table.** `data-detail` with
  JSON-stringified stack traces broke HTML attribute parsing (browser terminated
  the attribute mid-value, rendering the rest as visible text) even after
  `escAttr` escaping. Replaced with index-based lookup: entries stored in
  `logsState.entries[]`, rows use `onclick="showLogDetailByIndex(i)"`.
- **Admin panel content overflowing viewport width.** `</main>` was placed after
  the Settings tab; Notifications, Socials, Support and Logs tabs were flex
  siblings of `<main>` under `body { display: flex }`, losing width constraints.
  Moved `</main>` to after the Logs tab section.
- **Duplicate helper functions** — merged `fmtBytes` / `escapeHtml` duplicates in
  admin and conference pages; removed dead code paths.

### Security
- **22 Dependabot alerts patched** across mediasoup, multer, express and transitive
  dependencies. All 8 high-severity and 8 medium-severity advisories resolved.

### Performance
- **socket.io self-hosted** on all 7 pages that previously loaded it from
  `cdnjs.cloudflare.com`. The file is now served as `/socket.io/socket.io.js`
  directly from the backend — one fewer external dependency, no CDN round-trip,
  works fully offline.
- **Font preload hints** added to the landing page and all auth pages
  (`<link rel="preload" … as="font">`). Outfit woff2 starts downloading in
  parallel with CSS, eliminating the flash of system-ui on first visit.
- **Nginx caching** — images and fonts bumped from `max-age=3600` to
  `max-age=31536000, immutable`; gzip level raised to 6, SVG added to
  `gzip_types`, `gzip_proxied any` enabled. Security headers (`X-Frame-Options`,
  `X-Content-Type-Options`, etc.) propagated to all child location blocks
  (Nginx wipes parent `add_header` directives in child blocks — fixed).
- **Docker image trimmed** — `js/node_modules` (9.2 MB), `Conf/node_modules`
  (1.4 MB) and the unused `assets/logo_small.png` (868 KB) excluded via
  `.dockerignore`, reducing the Nginx image by ~11 MB.

## [1.3.0-beta] — 2026-06-20

### Added
- **Adaptive quality monitor** (`conf_room.js`). WebRTC stats are polled every 5 s
  via `RTCPeerConnection.getStats()` (P2P: all peer connections; SFU: send
  transport's underlying RTCPeerConnection). Four tiers are applied automatically
  based on measured RTT and outbound packet-loss fraction (two consecutive matching
  polls required to avoid flapping):

  | Tier | Trigger | Video | Audio | P2P bitrate cap |
  |------|---------|-------|-------|-----------------|
  | `excellent` | RTT < 50 ms, loss < 0.5 % | 1920 × 1080 @ 30 fps | stereo (ideal) | 4 Mbit/s |
  | `good` _(default)_ | RTT < 150 ms, loss < 2 % | 1280 × 720 @ 30 fps | stereo (ideal) | 2 Mbit/s |
  | `degraded` | RTT < 400 ms or loss < 8 % | 640 × 360 @ 20 fps | mono | 500 kbit/s |
  | `poor` | RTT ≥ 400 ms or loss ≥ 8 % | 320 × 180 @ 15 fps | mono | 200 kbit/s |

  Resolution and framerate are applied via `MediaStreamTrack.applyConstraints()`;
  audio channel count via the same API; P2P bitrate via
  `RTCRtpSender.setParameters()`. A transient toast notifies users on quality
  change and on recovery.
- **VP9 codec** registered in mediasoup `mediaCodecs` ahead of VP8. Chrome,
  Firefox and Edge negotiate VP9 automatically (~30–40 % bandwidth savings at
  equivalent visual quality); Safari and older browsers fall back to VP8.
- **Camera submenu with flip and rotate** in the conference room. The video
  control bar now has a dedicated camera menu (▾) with three actions: flip
  horizontal, flip vertical, and rotate 90°. Transforms are CSS-only and apply
  to the local preview only — the transmitted stream is unaffected. Works on
  desktop and mobile.
- **Mobile-responsive conference room.** Video grid, controls, and sidebars
  reworked for small screens: the wordmark swaps to the logo-mark below 480 px,
  mode cards collapse on narrow viewports, and the admin tables are wrapped in
  scroll containers. iOS input zoom (font-size < 16 px) is fixed.

### Changed
- **`x-google-start-bitrate` removed** from VP8 and VP9 codec parameters.
  mediasoup uses TWCC-based congestion control (GoogCCC), which converges on the
  right bitrate within 1–2 s regardless of this legacy Chrome-specific SDP hint.
- **`initialAvailableOutgoingBitrate`** raised from 800 kbit/s to **2.5 Mbit/s**.
  GoogCCC now starts with a budget sufficient for 720p without a ramp-up phase,
  consistent with the self-hosted STUN/TURN setup introduced in 1.2.0-beta.

## [1.2.0-beta] — 2026-06-16

### Added
- **Self-hosted fonts.** Outfit and JetBrains Mono are now served from
  `/assets/fonts/` as WOFF2 with proper `unicode-range` subsetting. All 13 HTML
  pages no longer reference Google Fonts — zero third-party requests on page load.
- **Bundled coturn STUN/TURN.** A `coturn/coturn` container starts automatically
  alongside the app. Config is passed entirely via CLI args so Docker Compose
  substitutes `COTURN_PUBLIC_IP` / `TURN_PASSWORD` before launch (coturn does not
  support shell variable syntax in config files).
- **ICE servers served from backend.** The server sends `iceServers` inside the
  `room-participants` socket event; `conf_room.js` populates `rtcConfig` from that
  response instead of hardcoding Google STUN addresses. Changing the STUN/TURN
  endpoint requires only an `.env` update — no frontend rebuild.
- **Auto-provision coturn in `deploy.sh`.** The deploy script provisions coturn
  on the dedicated TURN/SFU VPS automatically — installs Docker if absent, opens
  firewall ports, and starts/restarts the coturn container with credentials read
  from the main server's `.env`. `TURN_PASSWORD` is now generated automatically
  on first deploy.
- **Copyright notice** added to `LICENSE.md`
  (`Copyright © 2024–2026 axl214v. All rights reserved.`).
- **Repository made public** with branch protection on `main`: PRs require
  1 approval, force-push and branch deletion are disabled. Owner can still push
  directly.

### Changed
- `stunServer.js` defaults point to the dedicated coturn VPS; TURNS/5349 entry
  removed (not running); hardcoded fallback credential removed.
- `Docker.md` STUN/TURN section rewritten: documents `COTURN_PUBLIC_IP`, Option
  A (same VPS) vs Option B (dedicated VPS for IP privacy), and required firewall
  ports.
- `.env.example` STUN/TURN block updated with `COTURN_PUBLIC_IP` and production
  guidance comments.

### Fixed
- **Unauthenticated log endpoints.** `GET /api/logs/errors`, `GET /api/logs/stats`,
  and `DELETE /api/logs/errors` had no auth middleware despite containing user IDs
  and user-agents. All three now require `authenticateToken + requireRole('admin')`.

### Security
- **20 Dependabot vulnerabilities patched** (0 remaining):
  - `nodemailer` 6 → 9 (CRLF injection, DoS, SMTP command injection, TLS bypass)
  - `bcrypt` 5 → 6 (drops `@mapbox/node-pre-gyp` and vulnerable `tar`)
  - `path-to-regexp`, `qs`, `ws`, `ip-address`, `brace-expansion` via `npm audit fix`

### Privacy
- **Error telemetry disclosed.** `PRIVACY.md` and `/legal/privacy.html` now
  document the automatic browser error reporting: what is collected (error message,
  stack trace, URL, browser/OS, viewport, user ID, session ID), why, who can
  access it, and that it is never shared with third parties.

## [1.1.0-beta] — 2026-06-06

The first release tracked in this changelog. Covers everything between the
`1.0.0-beta` baseline and the Deep Space redesign.

### Added
- **Group calls (SFU).** mediasoup-backed conferences alongside classic P2P. The
  create form has a Private/Group mode selector with per-mode participant caps;
  the room negotiates RTP capabilities, transports, producers and consumers
  through the new `sfu/mediasoup.js` worker pool and `sfuSocket.js` handlers.
  `conferences.mode` (`p2p` | `sfu`) persists the choice.
- **Host & co-host moderation.** Kick, force-mute (audio/video/screen), chat-ban,
  and promote/demote co-host, with an in-room kebab-menu UI. State is
  session-scoped (in-memory).
- **Crypto donations.** Public `/donate` page with copy-to-clipboard wallet
  addresses and locally-generated QR codes (vendored `qrcode-generator`, **no
  external requests**). Managed from the admin **Socials** tab, which now handles
  donate / crypto / social link categories.
- **Support tickets.** Users open and track tickets with threaded replies
  (max 5 open per user); admins manage them from a dedicated tab.
- **In-app notifications.** Admin broadcast notifications with categories
  (info / update / maintenance / warning) and a real-time bell widget on the
  landing, app and admin surfaces, with a modal detail view.
- **Email flows.** Password-reset emails with a forgot-password rate limit,
  an email-verification banner with resend, and SMTP passwordless IP-relay
  support (`smtp_ignore_tls`).
- **Legal & privacy.** Browsable Privacy Policy and Terms pages (GDPR Art. 6
  basis, minimum age 16, breach notification), registration consent + age
  checkboxes, and a session-only cookie-consent banner.
- **Room pin/spotlight** mode for video tiles.
- **Conference editing** modal and a conference-ID badge on hosted cards.
- **Richer admin stats** — verified users, live socket connections, public/avg
  conference metrics, new stat cards, and auto-refresh.

### Changed
- **Deep Space Precision redesign** across all pages — new landing (call-mockup
  hero, gradient cards), image-based logo in nav and room header.
- **Logo optimized** from ~2 MB to ~95 KB; added a 256×256 square icon mark and
  refreshed favicons.
- **Backend upgraded to Node 22** (required by mediasoup 3.20+).
- License changed to **Polyform Noncommercial 1.0.0**; trademark added.

### Fixed
- **Landing performance** — removed the animated `backdrop-filter` / blur-orb
  jank that stuttered on macOS; promoted blur layers to the GPU and added
  `prefers-reduced-motion` handling.
- **Real client IP behind Cloudflare** — rate limiters now key off
  `CF-Connecting-IP` (`utils/ip.js`) instead of a spoofable forwarded header;
  fixed IPv6 (`::ffff:`) handling.
- Avatar-deletion path, `/uploads/` Nginx location precedence, and `no-cache`
  headers for JS/CSS to stop stale assets being served.
- Several auth bugs: `changePassword` crash, `forgotPassword` return value,
  reset-token invalidation on reissue, and silent `resend-verification`
  (no email enumeration).

### Security
- **Socket.IO JWT authentication is now enforced** — connections without a valid
  token in `socket.handshake.auth.token` are rejected.
- **Conference passwords are bcrypt-hashed** on create/update and verified with
  `bcrypt.compare` on join (previously stored in plain text).
- `/admin/` static files protected with Nginx `auth_request`.

## [1.0.0-beta] — 2026-04-30

Baseline release (pre-changelog). Summarized from history.

### Added
- Core peer-to-peer video conferencing (full-mesh WebRTC) with real-time chat,
  screen sharing and media controls.
- JWT authentication via `httpOnly` cookies; registration/login; bcrypt-hashed
  user passwords.
- Conference CRUD, scheduling (Scheduled/Ongoing/Ended computed from
  timestamps), public/private conferences, participant tracking.
- Admin panel, avatar upload, and client-side error logging to `/api/logs`.

[Unreleased]: https://github.com/axl214v/Meetify/compare/v2.3.0-beta...HEAD
[2.3.0-beta]: https://github.com/axl214v/Meetify/compare/v2.2.0-beta...v2.3.0-beta
[2.2.0-beta]: https://github.com/axl214v/Meetify/compare/v2.1.0-beta...v2.2.0-beta
[2.1.0-beta]: https://github.com/axl214v/Meetify/compare/v2.0.0-beta...v2.1.0-beta
[2.0.0-beta]: https://github.com/axl214v/Meetify/compare/v1.5.0-beta...v2.0.0-beta
[1.5.0-beta]: https://github.com/axl214v/Meetify/compare/v1.4.0-beta...v1.5.0-beta
[1.4.0-beta]: https://github.com/axl214v/Meetify/compare/v1.3.0-beta...v1.4.0-beta
[1.3.0-beta]: https://github.com/axl214v/Meetify/compare/v1.2.0-beta...v1.3.0-beta
[1.2.0-beta]: https://github.com/axl214v/Meetify/compare/v1.1.0-beta...v1.2.0-beta
[1.1.0-beta]: https://github.com/axl214v/Meetify/releases/tag/v1.1.0-beta
[1.0.0-beta]: https://github.com/axl214v/Meetify/releases/tag/v1.0.0-beta
