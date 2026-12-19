// Fills the table of "What we keep and for how long" with the numbers the server really uses
// (GET /api/public/retention), so this page cannot drift from the code.
(() => {
    const days = (n) => tn(n, '1 day', '{n} days');
    const months = (n) => tn(n, '1 month', '{n} months');

    const rows = (p) => [
        [t('Your account'), t('Until you delete it. An account nobody has used for {period} gets a warning by email, and is deleted at least 30 days later if nobody signs in.', { period: months(p.accountMonths) })],
        [t('An account whose email was never confirmed'), t('{period} after sign-up, if it is not being used.', { period: days(p.unverifiedDays) })],
        [t("Your place in somebody else's room"), t('{period} after you last used that room.', { period: months(p.membershipMonths) })],
        [t('A room nobody enters'), t('{period}. The host sees a warning in the last month and can keep it.', { period: months(p.roomMonths) })],
        [t('A room that ended or was closed'), t('{period} after the end.', { period: days(p.endedRoomDays) })],
        [t('Closed support tickets'), days(p.ticketDays)],
        [t('Feedback'), days(p.feedbackDays)],
        [t('Password reset and email links'), t('Until used or expired.')],
        [t('Reports'), days(p.reportDays)],
        [t('Log of moderation and admin actions'), days(p.auditDays)],
        [t('Backups'), t('{period}. Safety copies made just before the database is restored or merged are replaced by newer ones: the newest five of each kind stay.', { period: days(p.backupDays) })],
    ];

    document.addEventListener('DOMContentLoaded', async () => {
        const list = document.getElementById('periods');
        const add = (tag, text) => {
            const el = document.createElement(tag);
            el.textContent = text;
            list.appendChild(el);
        };
        try {
            const res = await fetch('/api/public/retention');
            if (!res.ok) throw new Error('Failed');
            const periods = await res.json();
            list.textContent = '';
            for (const [what, howLong] of rows(periods)) { add('dt', what); add('dd', howLong); }
        } catch {
            list.textContent = '';
            add('p', t('The numbers could not be loaded. Please try again later.'));
        }
    });
})();
