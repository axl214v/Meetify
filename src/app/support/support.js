const API = window.location.origin;
let currentUser = null;

const STATUS_LABEL = { open: 'Open', in_progress: 'In progress', closed: 'Closed' };
const STATUS_BADGE = { open: 'badge-accent', in_progress: 'badge-warning', closed: '' };
const CAT_LABEL    = { technical: 'Technical', account: 'Account', general: 'General', other: 'Other' };

function esc(str) {
    // quotes too: the result is also used inside attribute values
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function timeAgo(ts) {
    if (!ts) return '';
    const diff = Date.now() - new Date(ts).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1) return t('just now');
    if (m < 60) return t('{n}m ago', { n: m });
    const h = Math.floor(m / 60);
    if (h < 24) return t('{n}h ago', { n: h });
    return new Date(ts).toLocaleDateString(I18n.locale, { month: 'short', day: 'numeric' });
}

async function init() {
    try {
        const res  = await fetch(API + '/api/auth/me', { credentials: 'include' });
        const data = await res.json();
        if (!res.ok || !data.user) {
            document.getElementById('authWall').style.display = 'block';
            return;
        }
        currentUser = data.user;
        document.getElementById('navAuthBtn')?.remove();
        document.getElementById('ticketsView').style.display = 'block';
        loadTickets();
        wireForm();
    } catch {
        document.getElementById('authWall').style.display = 'block';
    }
}

function wireForm() {
    document.getElementById('btnNewTicket').addEventListener('click', () => {
        document.getElementById('formCard').classList.add('open');
        document.getElementById('btnNewTicket').style.display = 'none';
        document.getElementById('fTitle').focus();
    });

    document.getElementById('btnCancelForm').addEventListener('click', closeForm);

    document.getElementById('btnSubmitForm').addEventListener('click', doCreateTicket);

    document.getElementById('fMessage').addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') doCreateTicket();
    });
}

function closeForm() {
    document.getElementById('formCard').classList.remove('open');
    document.getElementById('btnNewTicket').style.display = '';
    document.getElementById('fTitle').value = '';
    document.getElementById('fMessage').value = '';
    document.getElementById('fCategory').value = 'technical';
}

async function loadTickets() {
    const list = document.getElementById('ticketList');
    try {
        const res   = await fetch(API + '/api/support/tickets', { credentials: 'include' });
        const data  = await res.json();
        const items = data.tickets || [];

        if (!items.length) {
            list.innerHTML = `<div class="state"><h3>${t('No tickets yet')}</h3><p>${t('If something is not working, tell us.')}</p><div class="state-actions"><a class="btn btn-primary" id="emptyNewBtn" href="#">${t('New ticket')}</a></div></div>`;
            document.getElementById('emptyNewBtn')?.addEventListener('click', e => {
                e.preventDefault();
                document.getElementById('btnNewTicket').click();
            });
            return;
        }

        list.innerHTML = items.map(tk => `
            <a class="conf-row ticket-row" href="/support/ticket.html?id=${tk.id}">
                <div class="conf-main">
                    <div class="conf-title">
                        <h3>${esc(tk.title)}</h3>
                        <span class="badge ${STATUS_BADGE[tk.status] || ''}">${esc(t(STATUS_LABEL[tk.status] || tk.status))}</span>
                    </div>
                    <div class="conf-meta">
                        <span>${esc(t(CAT_LABEL[tk.category] || tk.category))}</span>
                        <span>${timeAgo(tk.updated_at)}</span>
                        <span>${tn(tk.reply_count, '1 reply', '{n} replies')}</span>
                    </div>
                </div>
            </a>
        `).join('');
    } catch {
        list.innerHTML = `<div class="state"><p>${t('Could not load tickets. Try again later.')}</p></div>`;
    }
}

async function doCreateTicket() {
    const title    = document.getElementById('fTitle').value.trim();
    const category = document.getElementById('fCategory').value;
    const message  = document.getElementById('fMessage').value.trim();
    const btn      = document.getElementById('btnSubmitForm');

    if (!title)   { showNotification(t('Add a title.'), 'error'); return; }
    if (!message) { showNotification(t('Add a message.'), 'error'); return; }

    btn.disabled = true;
    btn.textContent = t('Submitting...');
    try {
        const res  = await fetch(API + '/api/support/tickets', {
            method:      'POST',
            credentials: 'include',
            headers:     { 'Content-Type': 'application/json' },
            body:        JSON.stringify({ title, category, message })
        });
        const data = await res.json();
        if (!res.ok) { showNotification(t(data.error || 'Could not create the ticket.'), 'error'); return; }
        window.location.href = `/support/ticket.html?id=${data.ticketId}`;
    } catch {
        showNotification(t('Network error. Try again.'), 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = t('Submit ticket');
    }
}

init();
