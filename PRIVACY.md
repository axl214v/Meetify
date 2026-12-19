# Privacy Policy

**Last updated: December 2026**

Meetify is an independent project maintained by a single developer. This policy explains what data we collect, why, and how we protect it.

---

## What we collect

| Data | Why |
|---|---|
| Email address | Account creation and login |
| Password hash (bcrypt) | Authentication — your plaintext password is never stored |
| Username | Display name inside the app |
| Avatar image | Optional, only if you upload one |
| Feedback | The text you send on the feedback page. It is anonymous and not linked to your account; an email is kept only if you add one to get a reply |
| Guest name | Only if a host allows guests and you join without an account: the name you type. It lives in a temporary token in your browser tab (12 hours at most) and in the memory of the room while you are in it. It is not saved in our database |

We do **not** collect IP address logs, behavioral analytics, or advertising data.

For security we keep an audit log of privileged actions: administrator actions, host and co-host moderation in a room (kick, mute, chat ban, co-host changes), sign-ins and password changes. Each entry holds only the account ID, the action, its target and the time. It contains no IP address, device data or message content, and entries are deleted after 90 days.

## Reports and safety

If you report a person or a room, we store what you chose to send: the category, your text, and, only if you attach them, the last chat messages shown on your screen (up to 20) and one picture. We also store who sent the report (your account, or the name you typed as a guest), the room, the person reported and the time. No IP address or device data is stored. Only the administrator can read reports. They are deleted after 90 days; a backup of our database may keep a copy for a limited time longer.

If an account is suspended, we keep the reason and the end date with the account. If a host blocks a person, we keep the two account numbers until the host unblocks them or one of the accounts is deleted.

What to do when something goes wrong in a call: [Safety and abuse](https://meetify.cc/legal/safety.html).

---

## How we use your data

Your data is used solely to operate your account. We do not sell, share, rent, or otherwise disclose your data to any third party, ever.

We may occasionally email registered users about the service itself (updates, maintenance, security). These messages contain a one-click unsubscribe link; unsubscribing never affects account emails such as email verification and password reset.

---

## Recording

Meetify never records calls. A participant (the host and co-hosts, and other participants if the host allows it) can record on their own device: the file is made in their browser and saved on their computer, and it is never sent to Meetify. Everybody in the room sees a REC mark with the recorder's name while a recording runs. We cannot prevent someone from recording their screen with another program; we only make our own recording feature visible.

## Where data is stored

All data is stored on a server located in **Switzerland**. Switzerland operates under the Federal Act on Data Protection (nFADP), which provides protections equivalent to or exceeding the EU GDPR.

---

## How long we keep your data

We delete what nobody uses: old rooms, your place in rooms you no longer visit, closed tickets, old feedback and accounts nobody has used for a long time. The periods are listed at [What we keep and for how long](https://meetify.cc/legal/retention.html).

When you delete your account, all associated data — email, password hash, username, avatar — is removed from our database. A backup may keep a copy until it is deleted too.

---

## Automatic error reporting

When a JavaScript error occurs in your browser, the app automatically sends a diagnostic report to our server. This report includes:

- the error message and stack trace
- the URL of the page where the error occurred
- your browser name, version, OS platform, and display language
- your viewport size
- your user ID (if you are logged in) and an anonymous session ID generated for the current tab

This data is used exclusively to diagnose and fix bugs. It is stored on our server, accessible only to administrators, and is not shared with any third party. No report is sent if no error occurs.

---

## Cookies

We use a single session cookie (`token`) strictly required for authentication. No tracking, advertising, or analytics cookies are used.

---

## Your rights

You have the right to:

- **Access** the data we hold about you
- **Correct** inaccurate data via your profile settings
- **Delete** your account and all associated data via your profile settings, or by emailing us

To exercise any of these rights, email **privacy@meetify.cc**. We will respond within one month as required by applicable law.

---

## Security

- Passwords are hashed with **bcrypt** (cost factor 10) and never stored in plaintext
- All connections use **HTTPS**
- Authentication uses short-lived **JWT** tokens stored in `httpOnly` cookies

---

## Legal basis for processing (GDPR Art. 6)

We process your personal data on the basis of **contract performance** (Art. 6(1)(b) GDPR): your email address and password are strictly necessary to create and operate your account. Without this data, the service cannot function.

We do not process data for any purpose beyond what is required to deliver the service.

---

## Minimum age

You must be at least **16 years old** to create an account. By registering, you confirm that you meet this requirement. If we become aware that a user is under 16, we will delete their account and all associated data without delay.

---

## Data breach notification

In the event of a data breach that poses a risk to your rights, we will notify the competent supervisory authority within 72 hours and inform affected users without undue delay.

---

## Changes to this policy

If we make material changes, we will update the "Last updated" date above. Continued use of the service after changes constitutes acceptance of the revised policy.

---

## Contact

Questions or requests: **privacy@meetify.cc**
