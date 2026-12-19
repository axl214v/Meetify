# A tour for reviewers

This is for somebody who wants to check what Meetify does in the browser. Rules for reporting what you find,
and what you may test, are in [SECURITY.md](SECURITY.md). No independent review has been done yet.

## What is public and what is not

Public (this repository): everything the browser gets, in `src/app`, plain HTML, CSS and JavaScript with no
build step, and the tools and tests around it.

Not public: the backend and the media server. So a review of this repository shows what the client sends and
does. It cannot show what the server does with it.

## Check that the live site is this code

- Open <https://meetify.cc/verify/>: your browser hashes the files it is served and compares them with
  `src/app/verify/manifest.json`.
- From a terminal: `node tools/verify-live.js https://meetify.cc` (exit code 1 on any difference).
- Compare the SHA-256 of the manifest with the one in the release notes on GitHub. The page and the manifest
  come from the same server, so the check in the browser alone does not protect you from that server.

## Where the client talks to the server

All requests go to the same origin. The media server is the one exception (`sfu.meetify.cc`, Group rooms).

| File | What it sends |
|---|---|
| `src/app/js/auth.js`, `src/app/js/reg.js` | sign in (email, password), sign up (email, name, password) |
| `src/app/js/resetpass.js`, `src/app/js/resetpass-confirm.js`, `src/app/js/verify-email.js` | email address, the token from the emailed link, a new password |
| `src/app/Conf/js/conf.js`, `src/app/Conf/js/conf_create.js` | list, create, edit and delete rooms; keep an unused room |
| `src/app/Conf/js/conf_join.js` | invite code or room number, room password; for a guest also the name |
| `src/app/Conf/js/room/signaling.js` | joining and the signaling events below |
| `src/app/Conf/js/room/session.js` | chat text |
| `src/app/Conf/js/room/actions.js` | host actions, leaving |
| `src/app/Conf/js/room/sfu.js` | Group calls: the media server connection |
| `src/app/Conf/js/room/` (the other files) | the rest of the room page; the events it sends are media state, hands, reactions, the recording mark and waiting-room decisions |
| `src/app/Conf/js/conf_report.js` | a report: only what the reporter ticks and writes |
| `src/app/profile/profile.js` | name, picture, password, block list, delete history, delete account |
| `src/app/support/support.js`, `src/app/support/ticket.js` | support tickets |
| `src/app/feedback/feedback.js` | a rating, a message and an optional contact, without an account |
| `src/app/err/error-logger.js` | automatic error reports: message, stack, page address with link secrets removed, browser and screen size, your user number |
| `src/app/js/notifications.js` | reads announcements |
| `src/app/admin/admin.js` | the admin panel; the server refuses it to anybody who is not an administrator |

`src/app/Conf/js/conf_recorder.js` records in the browser and makes no request.

Sign-in uses an `httpOnly`, `SameSite=Strict` cookie. To open the socket, the page asks the server for the token
(`GET /api/auth/token`), so scripts of the page can read it. A guest token is kept in `sessionStorage`.

## Signaling events (main server, Socket.IO)

The browser sends: `join-conference`, `offer`, `answer`, `ice-candidate`, `chat-message`, `media-state-change`,
`screen-share-start`, `screen-share-stop`, `hand-raise`, `hand-lower`, `reaction`, `recording-start`,
`recording-stop`, `leave-conference`, `host:kick`, `host:block`, `host:force-media`, `host:chat-ban`,
`host:promote-co-host`, `host:demote-co-host`, `host:lock`, `host:admit`, `host:deny`, `host:stop-recording`.

For a Group room it asks for a media server token with `sfu:get-server-config`.

The browser receives: `room-participants`, `user-connected`, `user-disconnected`, `offer`, `answer`,
`ice-candidate`, `chat-message`, `user-media-state`, `user-screen-share-start`, `user-screen-share-stop`,
`user-hand`, `user-reaction`, `user-recording`, `recording-stop-forced`, `user-role-change`, `user-kicked`,
`user-chat-banned`, `chat-banned`, `force-muted`, `force-disconnect`, `join-rejected`, `join-pending`,
`join-admitted`, `waiting-list`, `waiting-update`, `room-lock`, `room-settings`, `admin-notification`, `error`.

Media server events: `sfu:get-rtp-capabilities`, `sfu:create-transport`, `sfu:connect-transport`, `sfu:produce`,
`sfu:get-producers`, `sfu:consume`, `sfu:resume-consumer`, `sfu:close-producer`, `sfu:new-producer`,
`sfu:producer-closed`, `sfu:consumer-closed`.

## Media

- **Small rooms (peer-to-peer):** one `RTCPeerConnection` per other person, in `src/app/Conf/js/room/p2p.js`.
  Audio and video go directly between browsers. The list of STUN servers comes from the server with
  `room-participants`. Participants can see each other's IP address, as with every direct connection.
- **Group rooms:** `mediasoup-client` in the same file sends media to the media server, which forwards it.
  It is encrypted on the way, but the media server can read it. This is **not** end-to-end encryption.
- **Security code:** `src/app/Conf/js/conf_security.js` shows a code made from the DTLS certificate fingerprints
  of a connection, so two people can compare it aloud.

## What the browser stores

| Where | Keys |
|---|---|
| `localStorage` | `meetify-theme`, `meetify-lang`, `meetify-devices` (device ids), `recentConferences` (last 5 room numbers), `nb_last_seen` (announcements read), `cookie_accepted` |
| `sessionStorage` | `meetify-guest` (guest token), `meetify-rejoin` (invite code for one minute, to reload the room page) |
| Cookie | `token` (sign-in) |

## Claims and where to check them

| Claim | Where to look |
|---|---|
| No third-party scripts, fonts or trackers | the pages in `src/app`; the Network tab of your browser |
| No service worker, so nothing stale runs | `tests/pwa.test.js` |
| Web server logs hold no IP address | `src/app/nginx.conf`, `log_format anon` (the production file is not in the repository, so this cannot be checked from here) |
| Recording stays on the recorder's device and everybody sees the mark | `src/app/Conf/js/conf_recorder.js`, the `user-recording` event |
| How long data is kept | <https://meetify.cc/legal/retention.html> shows the numbers the server reports |

## Where we would look first

- Everything that puts a name or a message into the page (`innerHTML` in `Conf/js/room/`, `conf.js`, `admin.js`).
- What a person can do in a room they should not be in: the invite code, the room password, guests, the lock
  and the waiting room.
- The token that scripts can read, together with the report-only Content-Security-Policy.
