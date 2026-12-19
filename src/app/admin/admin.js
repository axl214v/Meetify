const API = window.location.origin;
const PAGE_SIZE = 20;

// ── State ──────────────────────────────────────────────────────────────
const state = {
    conf:  { page: 0, total: 0, search: '' },
    users: { page: 0, total: 0, search: '' }
};

// ── Auto-refresh ────────────────────────────────────────────────────────
const autoRefresh = {
    overview: { intervalId: null, countdownId: null, seconds: 30, remaining: 30, elId: 'overviewCountdown' },
    server:   { intervalId: null, countdownId: null, seconds: 15, remaining: 15, elId: 'serverCountdown' },
};

function startAutoRefresh(key, loadFn) {
    const cfg = autoRefresh[key];
    stopAutoRefresh(key);
    cfg.remaining = cfg.seconds;

    cfg.intervalId = setInterval(() => {
        if (document.hidden) return;
        cfg.remaining = cfg.seconds;
        loadFn();
    }, cfg.seconds * 1000);

    cfg.countdownId = setInterval(() => {
        if (document.hidden) return;
        cfg.remaining--;
        if (cfg.remaining < 0) cfg.remaining = cfg.seconds;
        const el = document.getElementById(cfg.elId);
        if (el) el.textContent = `↻ ${cfg.remaining}s`;
    }, 1000);

    const el = document.getElementById(cfg.elId);
    if (el) el.textContent = `↻ ${cfg.remaining}s`;
}

function stopAutoRefresh(key) {
    const cfg = autoRefresh[key];
    if (cfg.intervalId)   { clearInterval(cfg.intervalId);   cfg.intervalId   = null; }
    if (cfg.countdownId)  { clearInterval(cfg.countdownId);  cfg.countdownId  = null; }
    const el = document.getElementById(cfg.elId);
    if (el) el.textContent = '';
}

function resetCountdown(key) {
    autoRefresh[key].remaining = autoRefresh[key].seconds;
}

// ── Init ───────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    await guardAdmin();
    setupNav();
    setupThemeToggle();
    loadOverview();
    loadServerStats();
    loadBackupSettings();
    loadBackupHistory();
    loadRetention();
    loadGroupLimits();
    startAutoRefresh('overview', loadOverview);
    startAutoRefresh('server', loadServerStats);

    // Tabs
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    setupReports();

    // Refresh buttons
    document.getElementById('refreshOverview').addEventListener('click', () => {
        resetCountdown('overview');
        loadOverview();
    });
    document.getElementById('refreshConfs').addEventListener('click',    () => loadConferences(0));
    document.getElementById('refreshUsers').addEventListener('click',    () => loadUsers(0));
    document.getElementById('refreshServer').addEventListener('click',   () => {
        resetCountdown('server');
        loadServerStats();
    });
    document.getElementById('refreshSettings').addEventListener('click', loadSmtpSettings);
    document.getElementById('saveSmtp').addEventListener('click',      saveSmtpSettings);
    document.getElementById('testSmtp').addEventListener('click',      testSmtpConnection);
    document.getElementById('sendTestEmail').addEventListener('click',  sendTestEmail);
    document.getElementById('sendNotif').addEventListener('click',      sendNotification);
    document.getElementById('refreshNotifs').addEventListener('click',  loadNotifications);
    document.getElementById('previewEmail').addEventListener('click',        previewEmailBroadcast);
    document.getElementById('testEmailBroadcast').addEventListener('click',  sendEmailTest);
    document.getElementById('sendEmailBroadcast').addEventListener('click',  confirmEmailBroadcast);
    document.getElementById('refreshEmails').addEventListener('click',       loadEmailHistory);
    document.getElementById('refreshTickets').addEventListener('click',  loadAdminTickets);
    document.getElementById('refreshFeedback').addEventListener('click', loadFeedback);
    document.getElementById('refreshAudit').addEventListener('click', loadAudit);
    document.getElementById('auditFilter').addEventListener('change', loadAudit);
    document.getElementById('ticketStatusFilter').addEventListener('change', loadAdminTickets);
    document.getElementById('addSocialBtn').addEventListener('click',   addSocialLink);
    document.getElementById('refreshSocials').addEventListener('click', loadSocials);
    document.getElementById('refreshLogs').addEventListener('click',    () => { logsState.loaded = false; loadLogsTab(); });
    document.getElementById('clearLogsBtn').addEventListener('click',   confirmClearLogs);
    document.getElementById('socialPreset').addEventListener('change',  e => {
        const preset = SOCIAL_PRESETS[e.target.value];
        if (!preset) return;
        document.getElementById('socialLabel').value    = preset.label;
        document.getElementById('socialIcon').value     = preset.icon;
        document.getElementById('socialCategory').value = preset.category;
        if (preset.network) document.getElementById('socialNetwork').value = preset.network;
        toggleSocialFields();
    });
    document.getElementById('socialCategory').addEventListener('change', toggleSocialFields);

    // Search (debounced)
    document.getElementById('confSearch').addEventListener('input',  debounce(e => {
        state.conf.search = e.target.value.trim();
        loadConferences(0);
    }, 400));
    document.getElementById('userSearch').addEventListener('input', debounce(e => {
        state.users.search = e.target.value.trim();
        loadUsers(0);
    }, 400));
});

// ── Guard: redirect if not admin ────────────────────────────────────────
async function guardAdmin() {
    try {
        const res  = await apiFetch('/api/auth/me');
        const data = await res.json();
        if (!res.ok || data.user?.role !== 'admin') {
            window.location.href = '/auth/Auth.html';
            return;
        }
        const name = data.user.username || data.user.email || 'Admin';
        document.getElementById('adminName').textContent   = name;
        document.getElementById('adminAvatar').textContent = name[0].toUpperCase();
    } catch {
        window.location.href = '/auth/Auth.html';
    }
}

// ── Navigation ──────────────────────────────────────────────────────────
function switchTab(tab) {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));

    // Stop all auto-refresh, restart relevant ones
    stopAutoRefresh('overview');
    stopAutoRefresh('server');
    if (tab === 'overview') startAutoRefresh('overview', loadOverview);
    if (tab === 'server') {
        startAutoRefresh('server', loadServerStats);
        loadBackupSettings();
        loadBackupHistory();
        loadRetention();
        loadGroupLimits();
    }

    // Lazy load on first visit
    if (tab === 'conferences' && state.conf.total === 0)   loadConferences(0);
    if (tab === 'users'       && state.users.total === 0)  loadUsers(0);
    if (tab === 'settings')       loadSmtpSettings();
    if (tab === 'notifications')  loadNotifications();
    if (tab === 'email')          loadEmailHistory();
    else                          stopEmailPolling();
    if (tab === 'socials')        loadSocials();
    if (tab === 'support')        loadAdminTickets();
    if (tab === 'feedback')       loadFeedback();
    if (tab === 'reports')        loadReports();
    if (tab === 'audit')          loadAudit();
    if (tab === 'logs')           { if (!logsState.loaded) loadLogsTab(); }
}

function setupNav() {}  // placeholder — tabs wired in DOMContentLoaded

// ── Theme ───────────────────────────────────────────────────────────────
function setupThemeToggle() {
    document.getElementById('themeToggle').addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('meetify-theme', next); } catch (e) {}
    });
}

// ── Overview ────────────────────────────────────────────────────────────
async function loadOverview() {
    try {
        const res  = await apiFetch('/api/admin/stats');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        const { stats, recentUsers, recentConferences } = data;

        document.getElementById('statUsers').textContent         = fmt(stats.users);
        document.getElementById('statConferences').textContent   = fmt(stats.conferences);
        document.getElementById('statActive').textContent        = fmt(stats.activeConferences);
        document.getElementById('statJoins').textContent         = fmt(stats.totalJoins);
        document.getElementById('statVerified').textContent      = fmt(stats.verifiedUsers);
        document.getElementById('statSockets').textContent       = fmt(stats.socketConnections);
        document.getElementById('statPublic').textContent        = fmt(stats.publicConferences);
        document.getElementById('statAvg').textContent           = stats.avgParticipants ?? '0';
        document.getElementById('lastUpdated').textContent       = 'Updated ' + new Date().toLocaleTimeString();

        renderMiniTable('recentUsersTable', recentUsers, u => `
            <td>${escHtml(u.username || u.email)}</td>
            <td><span class="badge badge-${u.role}">${u.role}</span></td>
            <td>${timeAgo(u.created_at)}</td>
        `);

        renderMiniTable('recentConfsTable', recentConferences, c => `
            <td>${escHtml(c.name)}</td>
            <td>${escHtml(c.host || '—')}</td>
            <td>${timeAgo(c.created_at)}</td>
        `);

    } catch (e) {
        toast('Failed to load overview: ' + e.message, 'error');
    }
}

function renderMiniTable(id, rows, rowFn) {
    const tbody = document.querySelector(`#${id} tbody`);
    if (!rows?.length) {
        tbody.innerHTML = '<tr class="empty-row"><td colspan="3">No data</td></tr>';
        return;
    }
    tbody.innerHTML = rows.map(r => `<tr>${rowFn(r)}</tr>`).join('');
}

// ── Conferences ─────────────────────────────────────────────────────────
async function loadConferences(page = 0) {
    state.conf.page = page;
    const offset = page * PAGE_SIZE;
    const params = new URLSearchParams({ limit: PAGE_SIZE, offset });
    if (state.conf.search) params.set('search', state.conf.search);

    try {
        const res  = await apiFetch(`/api/admin/conferences?${params}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        state.conf.total = data.total;
        const tbody = document.querySelector('#confsTable tbody');

        if (!data.conferences?.length) {
            tbody.innerHTML = '<tr class="empty-row"><td colspan="7">No conferences found</td></tr>';
            document.getElementById('confPagination').innerHTML = '';
            return;
        }

        tbody.innerHTML = data.conferences.map(c => {
            const status = isActive(c) ? 'active' : 'ended';
            return `
            <tr>
                <td class="mono">#${c.id}</td>
                <td>${escHtml(c.name)}</td>
                <td>${escHtml(c.host_username || c.host_email || '—')}</td>
                <td class="mono">${c.participant_count ?? 0}${c.max_participants ? ' / ' + c.max_participants : ''}</td>
                <td><span class="badge badge-${status}">${status}</span></td>
                <td>${fmtDate(c.created_at)}</td>
                <td>
                    <div class="actions">
                        <button class="btn-sm btn-sm-danger" onclick="confirmDeleteConf(${c.id}, '${escAttr(c.name)}')">Delete</button>
                    </div>
                </td>
            </tr>`;
        }).join('');

        renderPagination('confPagination', state.conf.total, page, loadConferences);

    } catch (e) {
        toast('Failed to load conferences: ' + e.message, 'error');
    }
}

async function deleteConference(id) {
    try {
        const res = await apiFetch(`/api/admin/conferences/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error((await res.json()).error);
        toast('Conference deleted', 'success');
        loadConferences(state.conf.page);
        loadOverview();
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

function confirmDeleteConf(id, name) {
    showConfirmModal(
        '⚠',
        'Delete Conference',
        `Delete "${name}"? This cannot be undone.`,
        () => deleteConference(id)
    );
}

// ── Users ────────────────────────────────────────────────────────────────
async function loadUsers(page = 0) {
    state.users.page = page;
    const offset = page * PAGE_SIZE;
    const params = new URLSearchParams({ limit: PAGE_SIZE, offset });
    if (state.users.search) params.set('search', state.users.search);

    try {
        const res  = await apiFetch(`/api/admin/users?${params}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        state.users.total = data.total;
        const tbody = document.querySelector('#usersTable tbody');

        if (!data.users?.length) {
            tbody.innerHTML = '<tr class="empty-row"><td colspan="6">No users found</td></tr>';
            document.getElementById('userPagination').innerHTML = '';
            return;
        }

        tbody.innerHTML = data.users.map(u => `
            <tr>
                <td class="mono">#${u.id}</td>
                <td>${escHtml(u.username)}</td>
                <td>${escHtml(u.email)}</td>
                <td><span class="badge badge-${u.role}">${u.role}</span>${isSuspendedNow(u.suspended_until) ? `<div class="report-meta">suspended ${suspendedUntilText(u.suspended_until)}</div>` : ''}</td>
                <td>${fmtDate(u.created_at)}</td>
                <td>
                    <div class="actions">
                        ${isSuspendedNow(u.suspended_until) ? `<button class="btn-sm btn-sm-neutral" data-unsuspend="${Number(u.id)}">Unsuspend</button>` : ''}
                        <button class="btn-sm btn-sm-neutral"
                            onclick="confirmToggleRole(${u.id}, '${escAttr(u.username)}', '${u.role}')">
                            ${u.role === 'admin' ? '↓ Demote' : '↑ Promote'}
                        </button>
                        <button class="btn-sm btn-sm-danger"
                            onclick="confirmDeleteUser(${u.id}, '${escAttr(u.username)}')">Delete</button>
                    </div>
                </td>
            </tr>
        `).join('');

        renderPagination('userPagination', state.users.total, page, loadUsers);

    } catch (e) {
        toast('Failed to load users: ' + e.message, 'error');
    }
}

// ── Settings ─────────────────────────────────────────────────────────
async function loadSmtpSettings() {
    try {
        const res  = await apiFetch('/api/admin/settings/smtp');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        const s = data.settings;
        document.getElementById('smtpHost').value     = s.smtp_host     || '';
        document.getElementById('smtpPort').value     = s.smtp_port     || '587';
        document.getElementById('smtpUser').value     = s.smtp_user     || '';
        document.getElementById('smtpPassword').value = s.smtp_password || '';
        document.getElementById('smtpFrom').value     = s.smtp_from     || '';
        document.getElementById('smtpFromName').value = s.smtp_from_name || '';
        document.getElementById('smtpReplyTo').value  = s.smtp_reply_to  || '';
        document.getElementById('smtpSecure').value     = s.smtp_secure     || 'false';
        document.getElementById('smtpIgnoreTls').value = s.smtp_ignore_tls || 'false';
        document.getElementById('smtpEnabled').value   = s.smtp_enabled    || 'false';

        const badge = document.getElementById('smtpStatusBadge');
        badge.textContent = s.smtp_enabled === 'true' ? 'Enabled' : 'Disabled';
        badge.style.color = s.smtp_enabled === 'true' ? 'var(--success)' : 'var(--text3)';

        await loadVerificationStats();
    } catch (e) {
        toast('Failed to load SMTP settings: ' + e.message, 'error');
    }
}

async function saveSmtpSettings() {
    const body = {
        smtp_host:     document.getElementById('smtpHost').value.trim(),
        smtp_port:     document.getElementById('smtpPort').value.trim(),
        smtp_user:     document.getElementById('smtpUser').value.trim(),
        smtp_password: document.getElementById('smtpPassword').value,
        smtp_from:     document.getElementById('smtpFrom').value.trim(),
        smtp_from_name: document.getElementById('smtpFromName').value.trim(),
        smtp_reply_to:  document.getElementById('smtpReplyTo').value.trim(),
        smtp_secure:      document.getElementById('smtpSecure').value,
        smtp_ignore_tls:  document.getElementById('smtpIgnoreTls').value,
        smtp_enabled:     document.getElementById('smtpEnabled').value,
    };

    try {
        const res = await apiFetch('/api/admin/settings/smtp', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error((await res.json()).error);
        toast('SMTP settings saved', 'success');
        loadSmtpSettings();
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

async function testSmtpConnection() {
    try {
        const res  = await apiFetch('/api/admin/settings/smtp/test', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            toast('SMTP connection successful ✓', 'success');
        } else {
            toast('Connection failed: ' + (data.error || 'Unknown error'), 'error');
        }
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

async function sendTestEmail() {
    const to = document.getElementById('testEmailAddr').value.trim();
    if (!to) { toast('Enter email address', 'error'); return; }

    try {
        const res  = await apiFetch('/api/admin/settings/smtp/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ to })
        });
        const data = await res.json();
        if (data.success) {
            toast(`Test email sent to ${to}`, 'success');
        } else {
            toast('Send failed: ' + (data.error || 'Unknown'), 'error');
        }
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

async function loadVerificationStats() {
    try {
        const res  = await apiFetch('/api/admin/users?limit=100');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        const verified   = data.users.filter(u => u.email_verified).length;
        const unverified = data.users.filter(u => !u.email_verified);

        document.getElementById('verifiedCount').textContent =
            `${verified}/${data.total} verified`;

        const tbody = document.querySelector('#verificationTable tbody');
        if (!unverified.length) {
            tbody.innerHTML = '<tr class="empty-row"><td colspan="4">All users verified</td></tr>';
            return;
        }

        tbody.innerHTML = unverified.map(u => `
            <tr>
                <td>${escHtml(u.username)}</td>
                <td class="mono">${escHtml(u.email)}</td>
                <td><span class="badge badge-ended">Not verified</span></td>
                <td>
                    <button class="btn-sm btn-sm-neutral"
                        onclick="forceVerify(${u.id})">Force verify</button>
                </td>
            </tr>
        `).join('');
    } catch (e) {
        console.error('Verification stats error:', e);
    }
}

async function forceVerify(userId) {
    try {
        const res = await apiFetch(`/api/admin/users/${userId}/verify`, { method: 'POST' });
        if (!res.ok) throw new Error((await res.json()).error);
        toast('User verified', 'success');
        loadVerificationStats();
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

async function deleteUser(id) {
    try {
        const res = await apiFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error((await res.json()).error);
        toast('User deleted', 'success');
        loadUsers(state.users.page);
        loadOverview();
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

async function toggleRole(id, currentRole) {
    const newRole = currentRole === 'admin' ? 'user' : 'admin';
    try {
        const res = await apiFetch(`/api/admin/users/${id}/role`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: newRole })
        });
        if (!res.ok) throw new Error((await res.json()).error);
        toast(`Role changed to ${newRole}`, 'success');
        loadUsers(state.users.page);
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

function confirmDeleteUser(id, name) {
    showConfirmModal('⚠', 'Delete User', `Delete user "${name}"? This cannot be undone.`, () => deleteUser(id));
}

function confirmToggleRole(id, name, role) {
    const next = role === 'admin' ? 'user' : 'admin';
    showConfirmModal('◑', 'Change Role', `Change "${name}" role to ${next}?`, () => toggleRole(id, role));
}

// ── Server Stats ─────────────────────────────────────────────────────────
// Loaded when the tab is opened, not with the auto-refresh: that would overwrite what is being typed
async function loadGroupLimits() {
    try {
        const res  = await apiFetch('/api/admin/group-limits');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        document.getElementById('groupPeople').value   = data.people;
        document.getElementById('groupRoomsCap').value = data.rooms;
        document.getElementById('groupLive').textContent = `Now: ${data.live.people} people in ${data.live.rooms} rooms.`;
    } catch (e) {
        console.error('loadGroupLimits:', e);
    }
}

async function saveGroupLimits() {
    const number = (id) => { const v = document.getElementById(id).value.trim(); return v === '' ? null : Number(v); };
    try {
        const res = await apiFetch('/api/admin/group-limits', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ people: number('groupPeople'), rooms: number('groupRoomsCap') }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        toast('Limits saved', 'success');
        loadGroupLimits();
    } catch (e) {
        toast('Could not save: ' + e.message, 'error');
    }
}

async function loadServerStats() {
    try {
        const res  = await apiFetch('/api/admin/server');
        const d    = await res.json();
        if (!res.ok) throw new Error(d.error);

        document.getElementById('srvUptime').textContent   = fmtUptime(d.uptime);
        document.getElementById('srvNode').textContent     = d.nodeVersion;
        document.getElementById('srvPlatform').textContent = d.platform;
        document.getElementById('srvCores').textContent    = d.cpuCores + ' cores';
        document.getElementById('srvCpuModel').textContent = d.cpuModel;

        document.getElementById('memPercent').textContent  = d.memPercent + '%';
        document.getElementById('memUsed').textContent     = fmtBytes(d.memUsed);
        document.getElementById('memFree').textContent     = fmtBytes(d.memFree);
        document.getElementById('memTotal').textContent    = fmtBytes(d.memTotal);
        document.getElementById('memBar').style.width      = d.memPercent + '%';

        // Color mem bar by usage
        const bar = document.getElementById('memBar');
        bar.style.background = d.memPercent > 85
            ? 'var(--danger)'
            : d.memPercent > 65
                ? 'var(--warning)'
                : 'var(--accent)';

        const [l1, l5, l15] = d.loadAvg;
        document.getElementById('load1').textContent  = l1.toFixed(2);
        document.getElementById('load5').textContent  = l5.toFixed(2);
        document.getElementById('load15').textContent = l15.toFixed(2);

        const sub = document.getElementById('serverLastUpdated');
        if (sub) sub.textContent = 'Updated ' + new Date().toLocaleTimeString();

    } catch (e) {
        toast('Failed to load server stats: ' + e.message, 'error');
    }
}

// ── Pagination ────────────────────────────────────────────────────────────
function renderPagination(containerId, total, currentPage, loadFn) {
    const pages = Math.ceil(total / PAGE_SIZE);
    const el = document.getElementById(containerId);
    if (pages <= 1) { el.innerHTML = ''; return; }

    let html = '';
    for (let i = 0; i < pages; i++) {
        html += `<button class="page-btn${i === currentPage ? ' active' : ''}" onclick="${loadFn.name}(${i})">${i + 1}</button>`;
    }
    el.innerHTML = html;
}

// ── Confirm Modal ──────────────────────────────────────────────────────────
function showConfirmModal(icon, title, body, onConfirm) {
    const overlay = document.getElementById('confirmModal');
    document.getElementById('modalIcon').textContent  = icon;
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').textContent  = body;

    overlay.classList.add('open');

    const confirmBtn = document.getElementById('modalConfirm');
    const cancelBtn  = document.getElementById('modalCancel');

    const close = () => { overlay.classList.remove('open'); };

    confirmBtn.onclick = () => { close(); onConfirm(); };
    cancelBtn.onclick  = close;
    overlay.onclick    = e => { if (e.target === overlay) close(); };
}

// ── Toast ──────────────────────────────────────────────────────────────────
function toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    document.getElementById('toastContainer').appendChild(el);
    setTimeout(() => el.remove(), 3500);
}

// ── Helpers ────────────────────────────────────────────────────────────────
function apiFetch(url, opts = {}) {
    return fetch(API + url, { credentials: 'include', ...opts });
}

function escHtml(str) {
    // quotes too: the result is also used inside attribute values
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// For a value inside a quoted JS string inside an inline handler attribute: every character that could
// end the string or the attribute is written as a JS escape, so nothing HTML-special is left.
function escAttr(str) {
    return String(str ?? '').replace(/[\\'"<>&`\u0000-\u001f\u2028\u2029]/g,
        c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

function fmt(n) {
    return Number(n).toLocaleString();
}

function fmtDate(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtUptime(seconds) {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${seconds % 60}s`;
}

function fmtBytes(bytes) {
    if (bytes >= 1073741824) return (bytes / 1073741824).toFixed(1) + ' GB';
    if (bytes >= 1048576)    return (bytes / 1048576).toFixed(1) + ' MB';
    if (bytes >= 1024)       return (bytes / 1024).toFixed(1) + ' KB';
    return bytes + ' B';
}

function timeAgo(ts) {
    if (!ts) return '—';
    const diff = Date.now() - new Date(ts).getTime();
    const m = Math.floor(diff / 60000);
    if (m < 1)  return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
}

// ── Email broadcast ────────────────────────────────────────────────────────
const EMAIL_STATUS = {
    sending:     { label: 'Sending…',    color: 'var(--warning)', bg: 'var(--warning-subtle)' },
    completed:   { label: 'Completed',   color: 'var(--success)', bg: 'var(--success-subtle)' },
    interrupted: { label: 'Interrupted', color: 'var(--danger)', bg: 'var(--danger-subtle)'  }
};
let emailPollTimer = null;
let emailAudience  = 0;

function stopEmailPolling() {
    clearInterval(emailPollTimer);
    emailPollTimer = null;
}

function readEmailForm() {
    return {
        subject:  document.getElementById('emailSubject').value.trim(),
        body:     document.getElementById('emailBody').value.trim(),
        ctaLabel: document.getElementById('emailCtaLabel').value.trim(),
        ctaUrl:   document.getElementById('emailCtaUrl').value.trim()
    };
}

async function postEmail(path, payload) {
    const res = await apiFetch('/api/admin/broadcast' + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
}

async function loadEmailHistory() {
    const tbody = document.getElementById('emailsBody');
    try {
        const res  = await apiFetch('/api/admin/broadcast');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        emailAudience = data.audience;
        document.getElementById('emailAudience').textContent = `${fmt(data.audience)} recipients`;

        if (!data.campaigns.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text2);padding:24px;">No emails sent yet</td></tr>';
        } else {
            tbody.innerHTML = data.campaigns.map(c => {
                const st = EMAIL_STATUS[c.status] || EMAIL_STATUS.completed;
                const badge = `<span style="display:inline-block;padding:2px 7px;border-radius:4px;font-size:10px;font-weight:600;background:${st.bg};color:${st.color};text-transform:uppercase;letter-spacing:0.5px;">${st.label}</span>`;
                return `<tr>
                    <td style="white-space:nowrap;">${fmtDate(c.created_at)}</td>
                    <td style="font-weight:500;color:var(--text);">${escHtml(c.subject)}</td>
                    <td>${badge}</td>
                    <td>${fmt(c.recipients_total)}</td>
                    <td>${fmt(c.sent_count)}</td>
                    <td style="${c.failed_count ? 'color:var(--danger);' : ''}">${fmt(c.failed_count)}</td>
                    <td>${escHtml(c.created_by_name || '—')}</td>
                </tr>`;
            }).join('');
        }

        // Poll while a campaign is running, stop when it finishes
        if (data.sending && !emailPollTimer) emailPollTimer = setInterval(loadEmailHistory, 3000);
        if (!data.sending) stopEmailPolling();
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--danger);padding:24px;">${escHtml(e.message || 'Error loading history')}</td></tr>`;
        stopEmailPolling();
    }
}

async function previewEmailBroadcast() {
    try {
        const { html } = await postEmail('/preview', readEmailForm());
        document.getElementById('emailPreviewFrame').srcdoc = html;
        document.getElementById('emailPreviewCard').style.display = '';
    } catch (e) {
        toast(e.message, 'error');
    }
}

async function sendEmailTest() {
    const btn = document.getElementById('testEmailBroadcast');
    btn.disabled = true;
    try {
        const data = await postEmail('/test', readEmailForm());
        toast(`Test email sent to ${data.to}`, 'success');
    } catch (e) {
        toast(e.message, 'error');
    } finally {
        btn.disabled = false;
    }
}

function confirmEmailBroadcast() {
    const form = readEmailForm();
    if (!form.subject || !form.body) { toast('Subject and message are required', 'error'); return; }
    showConfirmModal('✉', 'Send email to all users',
        `"${form.subject}" will be sent to ${fmt(emailAudience)} users. This cannot be undone.`,
        sendEmailBroadcast);
}

async function sendEmailBroadcast() {
    const btn = document.getElementById('sendEmailBroadcast');
    btn.disabled = true;
    try {
        await postEmail('', readEmailForm());
        toast('Sending started', 'success');
        ['emailSubject', 'emailBody', 'emailCtaLabel', 'emailCtaUrl'].forEach(id => { document.getElementById(id).value = ''; });
        document.getElementById('emailPreviewCard').style.display = 'none';
        loadEmailHistory();
    } catch (e) {
        toast(e.message, 'error');
    } finally {
        btn.disabled = false;
    }
}

// ── Notifications ──────────────────────────────────────────────────────────
const NOTIF_CATEGORIES = {
    info:        { label: 'Info',        color: 'var(--accent-text)', bg: 'var(--accent-subtle)'  },
    update:      { label: 'Update',      color: 'var(--success)', bg: 'var(--success-subtle)'  },
    maintenance: { label: 'Maintenance', color: 'var(--warning)', bg: 'var(--warning-subtle)'  },
    warning:     { label: 'Warning',     color: 'var(--danger)', bg: 'var(--danger-subtle)'   }
};

async function loadNotifications() {
    try {
        const res  = await apiFetch('/api/admin/notifications');
        const data = await res.json();
        const tbody = document.getElementById('notifsBody');
        if (!res.ok) { tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--danger);padding:24px;">${escHtml(data.error)}</td></tr>`; return; }

        const list = data.notifications;
        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text2);padding:24px;">No notifications sent yet</td></tr>';
            return;
        }
        tbody.innerHTML = list.map(n => {
            const cat = NOTIF_CATEGORIES[n.category] || NOTIF_CATEGORIES.info;
            const badge = `<span style="display:inline-block;padding:2px 7px;border-radius:4px;font-size:10px;font-weight:600;background:${cat.bg};color:${cat.color};text-transform:uppercase;letter-spacing:0.5px;">${cat.label}</span>`;
            return `<tr>
                <td style="white-space:nowrap;">${fmtDate(n.created_at)}</td>
                <td>${badge}</td>
                <td style="font-weight:500;color:var(--text);">${escHtml(n.title)}</td>
                <td style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escAttr(n.message)}">${escHtml(n.message)}</td>
                <td>${escHtml(n.created_by_name || '—')}</td>
                <td><button class="btn-sm btn-sm-danger" onclick="confirmDeleteNotif(${n.id}, '${escAttr(n.title)}')">Delete</button></td>
            </tr>`;
        }).join('');
    } catch (e) {
        document.getElementById('notifsBody').innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--danger);padding:24px;">Error loading notifications</td></tr>`;
    }
}

async function sendNotification() {
    const title    = document.getElementById('notifTitle').value.trim();
    const message  = document.getElementById('notifMessage').value.trim();
    const category = document.getElementById('notifCategory').value;
    if (!title || !message) { toast('Title and message are required', 'error'); return; }

    const btn = document.getElementById('sendNotif');
    btn.disabled = true;
    btn.textContent = 'Sending...';
    try {
        const res = await apiFetch('/api/admin/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title, message, category })
        });
        const data = await res.json();
        if (!res.ok) { toast(data.error || 'Failed to send', 'error'); return; }
        toast('Notification sent to all users', 'success');
        document.getElementById('notifTitle').value   = '';
        document.getElementById('notifMessage').value = '';
        loadNotifications();
    } catch {
        toast('Failed to send notification', 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '◎ Send to all users';
    }
}

async function deleteNotification(id) {
    try {
        const res = await apiFetch(`/api/admin/notifications/${id}`, { method: 'DELETE' });
        if (!res.ok) { toast('Failed to delete notification', 'error'); return; }
        toast('Notification deleted', 'success');
        loadNotifications();
    } catch {
        toast('Failed to delete notification', 'error');
    }
}

function confirmDeleteNotif(id, title) {
    showConfirmModal('🗑', 'Delete Notification', `Delete "${title}"? Users will no longer see it in history.`, () => deleteNotification(id));
}

// ── Admin Support Tickets ─────────────────────────────────────────────────
const TICKET_STATUS = { open: 'Open', in_progress: 'In Progress', closed: 'Closed' };
const TICKET_CAT    = { technical: 'Technical', account: 'Account', general: 'General', other: 'Other' };

async function loadAdminTickets() {
    const status = document.getElementById('ticketStatusFilter').value;
    const tbody  = document.getElementById('ticketsBody');
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text2);padding:24px;">Loading...</td></tr>';

    try {
        const params = status ? `?status=${status}` : '';
        const res    = await apiFetch(`/api/admin/support/tickets${params}`);
        const data   = await res.json();
        if (!res.ok) throw new Error(data.error);

        const list = data.tickets;
        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:var(--text2);padding:24px;">No tickets found</td></tr>';
            return;
        }

        tbody.innerHTML = list.map(t => {
            const statusColor = t.status === 'open' ? 'active' : t.status === 'in_progress' ? 'scheduled' : 'ended';
            return `<tr>
                <td class="mono">#${t.id}</td>
                <td>${escHtml(t.username)}<br><small class="mono" style="color:var(--text3);">${escHtml(t.email)}</small></td>
                <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escAttr(t.title)}">${escHtml(t.title)}</td>
                <td>${escHtml(TICKET_CAT[t.category] || t.category)}</td>
                <td><span class="badge badge-${statusColor}">${escHtml(TICKET_STATUS[t.status] || t.status)}</span></td>
                <td>${timeAgo(t.updated_at)}</td>
                <td class="mono">${t.reply_count}</td>
                <td>
                    <div class="actions">
                        <a class="btn-sm btn-sm-neutral" href="/support/ticket.html?id=${t.id}" target="_blank">View</a>
                        <button class="btn-sm btn-sm-danger" onclick="confirmDeleteTicket(${t.id})">Delete</button>
                    </div>
                </td>
            </tr>`;
        }).join('');
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--danger);padding:24px;">${escHtml(e.message)}</td></tr>`;
    }
}

async function adminDeleteTicket(id) {
    try {
        const res = await apiFetch(`/api/admin/support/tickets/${id}`, { method: 'DELETE' });
        if (!res.ok) throw new Error((await res.json()).error);
        toast('Ticket deleted', 'success');
        loadAdminTickets();
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

function confirmDeleteTicket(id) {
    showConfirmModal('⚠', 'Delete Ticket', `Delete ticket #${id}? All replies will be lost.`, () => adminDeleteTicket(id));
}

// ── Socials ───────────────────────────────────────────────────────────────
const SOCIAL_PRESETS = {
    github:       { label: 'GitHub',           icon: '⌗',  category: 'social'  },
    telegram:     { label: 'Telegram',          icon: '✈',  category: 'social'  },
    discord:      { label: 'Discord',           icon: '◈',  category: 'social'  },
    twitter:      { label: 'Twitter / X',       icon: '✕',  category: 'social'  },
    instagram:    { label: 'Instagram',         icon: '◉',  category: 'social'  },
    youtube:      { label: 'YouTube',           icon: '▶',  category: 'social'  },
    vk:           { label: 'VK',               icon: '◎',  category: 'social'  },
    linkedin:     { label: 'LinkedIn',          icon: '◆',  category: 'social'  },
    boosty:       { label: 'Boosty',           icon: '⚡', category: 'donate'  },
    patreon:      { label: 'Patreon',          icon: '❤',  category: 'donate'  },
    kofi:         { label: 'Ko-fi',            icon: '☕', category: 'donate'  },
    buymeacoffee: { label: 'Buy Me a Coffee',   icon: '☕', category: 'donate'  },
    yoomoney:     { label: 'ЮMoney',           icon: '₽',  category: 'donate'  },
    tinkoff:      { label: 'Tinkoff',          icon: '💳', category: 'donate'  },
    paypal:       { label: 'PayPal',           icon: '💰', category: 'donate'  },
    btc:          { label: 'Bitcoin',          icon: '₿',  category: 'crypto', network: 'Bitcoin' },
    eth:          { label: 'Ethereum',         icon: 'Ξ',  category: 'crypto', network: 'Ethereum · ERC-20' },
    usdt_trc20:   { label: 'USDT',             icon: '₮',  category: 'crypto', network: 'Tron · TRC-20' },
    ton:          { label: 'TON',              icon: '💎', category: 'crypto', network: 'The Open Network' },
    sol:          { label: 'Solana',           icon: '◎',  category: 'crypto', network: 'Solana' },
};

let socialsData = [];

async function loadSocials() {
    try {
        const res  = await apiFetch('/api/admin/settings/socials');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        socialsData = data.links || [];
        renderSocials();
    } catch (e) {
        toast('Failed to load social links: ' + e.message, 'error');
    }
}

function renderSocials() {
    const tbody = document.getElementById('socialsBody');
    if (!socialsData.length) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text2);padding:24px;">No links added yet</td></tr>';
        return;
    }
    tbody.innerHTML = socialsData.map((s, i) => {
        const catLabel = s.category === 'donate' ? 'Donate' : s.category === 'crypto' ? 'Crypto' : 'Social';
        const catClass = s.category === 'social' ? 'ended' : 'active';
        const target   = s.category === 'crypto'
            ? `${escHtml(s.address || '')}${s.network ? ` <span style="color:var(--text3);">· ${escHtml(s.network)}</span>` : ''}`
            : `<a href="${escAttr(s.url)}" target="_blank" rel="noopener" style="color:var(--accent);">${escHtml(s.url)}</a>`;
        return `
        <tr>
            <td style="font-size:18px;text-align:center;">${escHtml(s.icon || '🔗')}</td>
            <td style="font-weight:500;">${escHtml(s.label)}</td>
            <td class="mono" style="max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${target}</td>
            <td>
                <span class="badge badge-${catClass}" style="font-size:10px;">${catLabel}</span>
            </td>
            <td>
                <button class="btn-sm btn-sm-neutral" onclick="toggleSocialVisible(${i})">
                    ${s.visible !== false ? '👁 Visible' : '— Hidden'}
                </button>
            </td>
            <td>
                <button class="btn-sm btn-sm-danger" onclick="confirmDeleteSocial(${i}, '${escAttr(s.label)}')">Delete</button>
            </td>
        </tr>`;
    }).join('');
}

async function persistSocials() {
    try {
        const res = await apiFetch('/api/admin/settings/socials', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ links: socialsData })
        });
        if (!res.ok) throw new Error((await res.json()).error);
        toast('Saved', 'success');
        renderSocials();
    } catch (e) {
        toast('Error: ' + e.message, 'error');
    }
}

function toggleSocialFields() {
    const isCrypto = document.getElementById('socialCategory').value === 'crypto';
    document.getElementById('urlFieldWrap').style.display    = isCrypto ? 'none' : 'block';
    document.getElementById('cryptoFieldWrap').style.display = isCrypto ? 'flex' : 'none';
}

function addSocialLink() {
    const label    = document.getElementById('socialLabel').value.trim();
    let   icon     = document.getElementById('socialIcon').value.trim();
    const category = document.getElementById('socialCategory').value;
    const preset   = document.getElementById('socialPreset').value;

    if (!label) { toast('Label is required', 'error'); return; }

    if (category === 'crypto') {
        const address = document.getElementById('socialAddress').value.trim();
        const network = document.getElementById('socialNetwork').value.trim();
        if (!address) { toast('Wallet address is required', 'error'); return; }
        socialsData.push({
            id: Date.now(), platform: preset || 'crypto', label,
            icon: icon || '🪙', address, network, category, visible: true
        });
    } else {
        const url = document.getElementById('socialUrl').value.trim();
        if (!url) { toast('URL is required', 'error'); return; }
        try { new URL(url); } catch { toast('Invalid URL', 'error'); return; }
        socialsData.push({
            id: Date.now(), platform: preset || 'custom', label,
            icon: icon || '🔗', url, category, visible: true
        });
    }
    persistSocials();

    document.getElementById('socialPreset').value   = '';
    document.getElementById('socialLabel').value    = '';
    document.getElementById('socialIcon').value     = '';
    document.getElementById('socialUrl').value      = '';
    document.getElementById('socialAddress').value  = '';
    document.getElementById('socialNetwork').value  = '';
    document.getElementById('socialCategory').value = 'social';
    toggleSocialFields();
}

function toggleSocialVisible(index) {
    if (!socialsData[index]) return;
    socialsData[index].visible = socialsData[index].visible === false;
    persistSocials();
}

function confirmDeleteSocial(index, label) {
    showConfirmModal('⚠', 'Delete Link', `Remove "${label}" from social links?`, () => {
        socialsData.splice(index, 1);
        persistSocials();
    });
}

// ── Backup ──────────────────────────────────────────────────────────────────
async function downloadBackup() {
    const btn = document.getElementById('backupDownloadBtn');
    btn.disabled = true;
    btn.textContent = 'Preparing…';
    try {
        const res = await apiFetch('/api/admin/backup');
        if (!res.ok) throw new Error((await res.json()).error || res.statusText);
        const blob = await res.blob();
        const url  = URL.createObjectURL(blob);
        const a    = Object.assign(document.createElement('a'), {
            href: url,
            download: `meetify-backup-${new Date().toISOString().slice(0, 10)}.zip`
        });
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast('Backup downloaded', 'success');
    } catch (e) {
        toast('Backup failed: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '↓ Download to Browser';
    }
}

async function runBackupNow() {
    const btn = document.getElementById('backupRunBtn');
    btn.disabled = true;
    btn.textContent = 'Running…';
    try {
        const res = await apiFetch('/api/admin/backup/run', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        toast(`Backup saved: ${data.filename}`, 'success');
        loadBackupHistory();
    } catch (e) {
        toast('Backup failed: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
        btn.textContent = '▶ Run Now (save to dest)';
    }
}

async function loadRetention() {
    const box = document.getElementById('retentionInfo');
    try {
        const res  = await apiFetch('/api/admin/retention');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        const row = (a, b) => `<tr><td>${escHtml(a)}</td><td>${escHtml(b)}</td></tr>`;
        const table = (rows) => `<table class="data-table"><tbody>${rows}</tbody></table>`;
        const last = data.lastRun
            ? `<p class="panel-sub">Last run: ${escHtml(new Date(data.lastRun.at).toLocaleString())}</p>` +
              table(Object.entries(data.lastRun.counts).map(([k, v]) => row(k, v)).join(''))
            : '<p class="panel-sub">The cleanup has not run yet.</p>';
        box.innerHTML = table(Object.entries(data.periods).map(([k, v]) => row(k, v)).join('')) + last;
    } catch (e) {
        box.innerHTML = `<p class="panel-sub">Could not load: ${escHtml(e.message)}</p>`;
    }
}

function runRetentionNow() {
    showConfirmModal('⚠', 'Run cleanup', 'Delete everything that is past its period now? This cannot be undone.', runRetention);
}

async function runRetention() {
    const btn = document.getElementById('retentionRunBtn');
    btn.disabled = true;
    try {
        const res  = await apiFetch('/api/admin/retention/run', { method: 'POST' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        toast('Cleanup done', 'success');
        loadRetention();
    } catch (e) {
        toast('Cleanup failed: ' + e.message, 'error');
    } finally {
        btn.disabled = false;
    }
}

async function loadBackupSettings() {
    try {
        const res  = await apiFetch('/api/admin/backup/settings');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        document.getElementById('bkpSchedule').value = data.schedule || 'off';
        document.getElementById('bkpHour').value     = data.scheduleHour ?? 2;
        document.getElementById('bkpDay').value      = data.scheduleDay  ?? 0;
        document.getElementById('bkpDest').value     = data.destination || 'local';
        const ssh = data.ssh || {};
        document.getElementById('bkpSshHost').value  = ssh.host || '';
        document.getElementById('bkpSshPort').value  = ssh.port || 22;
        document.getElementById('bkpSshUser').value  = ssh.user || '';
        document.getElementById('bkpSshPass').value  = ssh.password || '';
        document.getElementById('bkpSshPath').value  = ssh.remotePath || '/backups';
        onBkpScheduleChange();
        onBkpDestChange();
    } catch (e) {
        console.error('loadBackupSettings:', e);
    }
}

async function saveBackupSettings() {
    const settings = {
        schedule:    document.getElementById('bkpSchedule').value,
        scheduleHour: parseInt(document.getElementById('bkpHour').value) || 0,
        scheduleDay:  parseInt(document.getElementById('bkpDay').value)  || 0,
        destination: document.getElementById('bkpDest').value,
        ssh: {
            host:       document.getElementById('bkpSshHost').value.trim(),
            port:       parseInt(document.getElementById('bkpSshPort').value) || 22,
            user:       document.getElementById('bkpSshUser').value.trim(),
            password:   document.getElementById('bkpSshPass').value,
            remotePath: document.getElementById('bkpSshPath').value.trim() || '/backups',
        },
    };
    try {
        const res = await apiFetch('/api/admin/backup/settings', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(settings),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        toast('Backup settings saved', 'success');
    } catch (e) {
        toast('Save failed: ' + e.message, 'error');
    }
}

async function loadBackupHistory() {
    const el = document.getElementById('backupHistoryList');
    if (!el) return;
    try {
        const res  = await apiFetch('/api/admin/backup/history');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (!data.length) {
            el.innerHTML = '<p style="font-size:13px;color:var(--text2);">No local backups yet.</p>';
            return;
        }
        el.innerHTML = `<table class="data-table" style="margin:0;">
            <thead><tr><th>File</th><th>Size</th><th>Date</th><th></th></tr></thead>
            <tbody>${data.map(b => `
                <tr>
                    <td class="mono" style="font-size:12px;">${escHtml(b.filename)}</td>
                    <td>${fmtBytes(b.size)}</td>
                    <td>${new Date(b.createdAt).toLocaleString()}</td>
                    <td style="white-space:nowrap;">
                        <button class="btn-sm btn-sm-neutral" onclick="downloadStoredBackup('${escAttr(b.filename)}')">Download</button>
                        <button class="btn-sm btn-sm-neutral" onclick="openRestoreModal('${escAttr(b.filename)}')">Restore</button>
                        <button class="btn-sm btn-sm-danger" onclick="deleteBackupFile('${escAttr(b.filename)}')">Delete</button>
                    </td>
                </tr>`).join('')}
            </tbody></table>`;
    } catch (e) {
        el.innerHTML = `<p style="font-size:13px;color:var(--danger);">${escHtml(e.message)}</p>`;
    }
}

async function deleteBackupFile(filename) {
    if (!confirm(`Delete backup "${filename}"?`)) return;
    try {
        const res = await apiFetch(`/api/admin/backup/history/${encodeURIComponent(filename)}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        toast('Backup deleted', 'success');
        loadBackupHistory();
    } catch (e) {
        toast('Delete failed: ' + e.message, 'error');
    }
}

// fmtBytes defined above (line ~607)

async function downloadStoredBackup(filename) {
    try {
        const res = await apiFetch(`/api/admin/backup/history/${encodeURIComponent(filename)}`);
        if (!res.ok) throw new Error((await res.json()).error || res.statusText);
        const url = URL.createObjectURL(await res.blob());
        const a = Object.assign(document.createElement('a'), { href: url, download: filename });
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
    } catch (e) {
        toast('Download failed: ' + e.message, 'error');
    }
}

// XHR instead of fetch: upload progress
function uploadBackupFile(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) { toast('Only .zip backups can be uploaded', 'error'); return; }

    const btn = document.getElementById('backupUploadBtn');
    const label = btn.textContent;
    const reset = () => { btn.disabled = false; btn.textContent = label; };
    btn.disabled = true;
    btn.textContent = 'Uploading 0%';

    const form = new FormData();
    form.append('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', API + '/api/admin/backup/upload');
    xhr.withCredentials = true;
    xhr.upload.onprogress = e => {
        if (e.lengthComputable) btn.textContent = `Uploading ${Math.round(e.loaded / e.total * 100)}%`;
    };
    xhr.onerror = () => { reset(); toast('Upload failed: network error', 'error'); };
    xhr.onload = () => {
        reset();
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* non-JSON (e.g. proxy error page) */ }
        if (xhr.status < 200 || xhr.status >= 300) {
            const hint = xhr.status === 413 ? 'File is too large' : (data.error || `HTTP ${xhr.status}`);
            toast('Upload failed: ' + hint, 'error');
            return;
        }
        toast('Backup uploaded and verified', 'success');
        loadBackupHistory();
        openRestoreModal(data.filename);
    };
    xhr.send(form);
}

async function openRestoreModal(filename) {
    let info;
    try {
        const res = await apiFetch(`/api/admin/backup/history/${encodeURIComponent(filename)}/inspect`);
        info = await res.json();
        if (!res.ok) throw new Error(info.error);
    } catch (e) {
        toast('Cannot read backup: ' + e.message, 'error');
        return;
    }

    const admins = info.users.admins;
    document.getElementById('restoreInfo').innerHTML = `
        <div><strong>File:</strong> <span class="mono">${escHtml(filename)}</span></div>
        <div><strong>Created:</strong> ${info.createdAt ? escHtml(new Date(info.createdAt).toLocaleString()) : 'unknown'}</div>
        <div><strong>Users:</strong> ${fmt(info.users.total)} &nbsp; <strong>Uploaded files:</strong> ${fmt(info.uploadFiles)}</div>
        <div><strong>Admins in backup:</strong> ${admins.length ? admins.map(a => escHtml(a.email)).join(', ') : '<span style="color:var(--danger)">none</span>'}</div>
        <div style="margin-top:6px;">${info.tables.map(t => `${escHtml(t.name)}: ${fmt(t.rows)}`).join(' · ')}</div>`;

    const smtp = document.getElementById('restoreSmtp');
    const bkp = document.getElementById('restoreBkpConfig');
    const noAdmin = document.getElementById('restoreNoAdmin');
    const overwrite = document.getElementById('mergeOverwrite');
    const preview = document.getElementById('mergePreview');
    const input = document.getElementById('restoreConfirmInput');
    const confirmBtn = document.getElementById('restoreConfirm');
    const modeRadios = document.querySelectorAll('input[name="restoreMode"]');
    smtp.checked = bkp.checked = noAdmin.checked = overwrite.checked = false;
    modeRadios.forEach(r => { r.checked = r.value === 'replace'; });
    input.value = '';
    preview.innerHTML = '';
    document.getElementById('restoreNoAdminRow').style.display = admins.length ? 'none' : 'block';

    const mode = () => document.querySelector('input[name="restoreMode"]:checked').value;
    const word = () => (mode() === 'merge' ? 'MERGE' : 'RESTORE');
    const label = () => (mode() === 'merge' ? 'Merge' : 'Restore');
    const update = () => {
        confirmBtn.disabled = input.value !== word() || (mode() === 'replace' && !admins.length && !noAdmin.checked);
    };
    const applyMode = () => {
        const merge = mode() === 'merge';
        document.getElementById('restoreReplaceBox').style.display = merge ? 'none' : '';
        document.getElementById('restoreMergeBox').style.display = merge ? '' : 'none';
        document.getElementById('restoreTitle').textContent = merge ? 'Merge backup' : 'Restore backup';
        document.getElementById('restoreWord').textContent = word();
        confirmBtn.textContent = label();
        input.value = '';
        update();
    };
    modeRadios.forEach(r => { r.onchange = applyMode; });
    input.oninput = noAdmin.onchange = update;
    overwrite.onchange = () => { preview.innerHTML = ''; };
    applyMode();

    const renderPreview = r => {
        const rows = Object.entries(r.tables).map(([name, t]) =>
            `<tr><td>${escHtml(name)}</td><td>+${fmt(t.added)}</td><td>${fmt(t.matched)}</td>` +
            `<td>${r.overwrite ? fmt(t.updated) : '–'}</td><td>${fmt(t.skipped)}</td></tr>`).join('');
        const notes = [];
        if (r.demotedAdmins) notes.push(`${fmt(r.demotedAdmins)} admin(s) from the backup will be added as regular users`);
        r.warnings.forEach(w => notes.push(escHtml(w)));
        return `<table class="data-table" style="margin:0"><thead><tr><th>Table</th><th>Added</th><th>Already here</th><th>Overwritten</th><th>Skipped</th></tr></thead><tbody>${rows}</tbody></table>` +
            (notes.length ? `<ul style="margin:8px 0 0 16px;padding:0">${notes.map(n => `<li>${n}</li>`).join('')}</ul>` : '');
    };

    const previewBtn = document.getElementById('mergePreviewBtn');
    previewBtn.onclick = async () => {
        previewBtn.disabled = true;
        preview.textContent = 'Calculating…';
        try {
            const res = await apiFetch('/api/admin/backup/merge/preview', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filename, overwrite: overwrite.checked }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            preview.innerHTML = renderPreview(data);
        } catch (e) {
            preview.innerHTML = `<span style="color:var(--danger)">${escHtml(e.message)}</span>`;
        } finally {
            previewBtn.disabled = false;
        }
    };

    const overlay = document.getElementById('restoreModal');
    const close = () => overlay.classList.remove('open');
    document.getElementById('restoreCancel').onclick = close;
    overlay.onclick = e => { if (e.target === overlay) close(); };
    confirmBtn.onclick = async () => {
        const merging = mode() === 'merge';
        confirmBtn.disabled = true;
        confirmBtn.textContent = merging ? 'Merging…' : 'Restoring…';
        try {
            const res = await apiFetch(merging ? '/api/admin/backup/merge' : '/api/admin/backup/restore', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(merging
                    ? { filename, confirm: input.value, overwrite: overwrite.checked }
                    : {
                        filename,
                        confirm: input.value,
                        restoreSmtp: smtp.checked,
                        restoreBackupConfig: bkp.checked,
                        allowNoAdmin: noAdmin.checked,
                    }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            close();
            if (merging) {
                toast('Merged. Safety copy: ' + data.safetyBackup, 'success');
                loadBackupHistory();
                return;
            }
            toast('Restored. Redirecting to login…', 'success');
            setTimeout(() => { window.location.href = '/auth/Auth.html'; }, 2000);
        } catch (e) {
            toast((merging ? 'Merge' : 'Restore') + ' failed: ' + e.message, 'error');
            confirmBtn.textContent = label();
            update();
            loadBackupHistory();
        }
    };
    overlay.classList.add('open');
}

function onBkpScheduleChange() {
    const v = document.getElementById('bkpSchedule').value;
    document.getElementById('bkpHourRow').style.display = (v === 'daily' || v === 'weekly') ? '' : 'none';
    document.getElementById('bkpDayRow').style.display  = v === 'weekly' ? '' : 'none';
}

function onBkpDestChange() {
    const v = document.getElementById('bkpDest').value;
    document.getElementById('bkpSshSection').style.display = v === 'ssh' ? '' : 'none';
}

function isActive(conf) {
    const now = Date.now();
    const start = conf.start_time ? new Date(conf.start_time).getTime() : 0;
    const end   = conf.end_time   ? new Date(conf.end_time).getTime()   : Infinity;
    return start <= now && now <= end;
}

function debounce(fn, ms) {
    let t;
    return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ── Audit log ─────────────────────────────────────────────────────────────
async function loadAudit() {
    const tbody = document.getElementById('auditBody');
    const filter = document.getElementById('auditFilter').value;
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:24px;">Loading...</td></tr>';
    try {
        const res  = await apiFetch('/api/admin/audit?limit=200' + (filter ? '&action=' + encodeURIComponent(filter) : ''));
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        if (!data.entries.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text2);padding:24px;">No entries yet</td></tr>';
            return;
        }
        tbody.innerHTML = data.entries.map(e => `<tr>
            <td>${timeAgo(e.created_at)}</td>
            <td>${e.actor_id ? escHtml(e.actor_name || 'deleted user') + ' <span class="mono">#' + e.actor_id + '</span>' : '—'}</td>
            <td class="mono">${escHtml(e.action)}</td>
            <td class="mono">${e.target_id ? escHtml((e.target_type || '') + ' ' + e.target_id) : '—'}</td>
            <td class="mono" style="max-width:320px;word-break:break-word;">${e.details ? escHtml(e.details) : ''}</td>
        </tr>`).join('');
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--danger);padding:24px;">${escHtml(err.message)}</td></tr>`;
    }
}

// ── Admin Feedback (anonymous) ────────────────────────────────────────────
async function loadFeedback() {
    const tbody = document.getElementById('feedbackBody');
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text2);padding:24px;">Loading...</td></tr>';
    try {
        const res  = await apiFetch('/api/admin/feedback');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        document.getElementById('feedbackSub').textContent = data.stats.total
            ? `${data.stats.total} messages${data.stats.avg_rating ? ' · average rating ' + data.stats.avg_rating + ' / 5' : ''}`
            : 'Anonymous messages from the feedback page';

        if (!data.items.length) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text2);padding:24px;">No feedback yet</td></tr>';
            return;
        }
        tbody.innerHTML = data.items.map(f => `<tr>
            <td class="mono">#${f.id}</td>
            <td class="mono">${f.rating ? f.rating + ' / 5' : '—'}</td>
            <td>${escHtml(f.category)}</td>
            <td style="max-width:420px;white-space:pre-wrap;word-break:break-word;">${escHtml(f.message)}</td>
            <td>${f.contact ? escHtml(f.contact) : '—'}</td>
            <td>${timeAgo(f.created_at)}</td>
            <td><div class="actions"><button class="btn-sm btn-sm-danger" onclick="confirmDeleteFeedback(${f.id})">Delete</button></div></td>
        </tr>`).join('');
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--danger);padding:24px;">${escHtml(e.message)}</td></tr>`;
    }
}

function confirmDeleteFeedback(id) {
    showConfirmModal('⚠', 'Delete feedback', `Delete message #${id}?`, async () => {
        try {
            const res = await apiFetch(`/api/admin/feedback/${id}`, { method: 'DELETE' });
            if (!res.ok) throw new Error((await res.json()).error);
            toast('Deleted', 'success');
            loadFeedback();
        } catch (e) {
            toast('Error: ' + e.message, 'error');
        }
    });
}

// ── Reports ────────────────────────────────────────────────────────────────
const isSuspendedNow = (until) => !!until && new Date(until) > new Date();
const suspendedUntilText = (until) => (new Date(until).getFullYear() >= 9999 ? 'with no end' : 'until ' + fmtDate(until));
const REPORT_LABELS = {
    harassment: 'Harassment or bullying', hate: 'Hate speech', sexual: 'Sexual content',
    violence: 'Violence or threats', fraud: 'Fraud or a scam', spam: 'Spam', other: 'Something else'
};

async function reportRequest(url, method, body) {
    const res = await apiFetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.message || 'Request failed');
    return data;
}

function reportCard(r) {
    const reporter = r.reporter_id ? (r.reporter_name || `#${r.reporter_id}`)
        : r.reporter_guest_name ? `guest: ${r.reporter_guest_name}` : 'deleted account';
    const target = r.target_type === 'room' ? 'the whole room'
        : `${r.target_name || '?'}${r.target_type === 'guest' ? ' (guest, no account)' : r.target_user_id ? ` #${r.target_user_id}` : ' (deleted account)'}`;
    let chat = [];
    try { chat = JSON.parse(r.chat_excerpt || '[]'); } catch { /* not shown */ }
    const suspended = isSuspendedNow(r.target_suspended_until);
    const id = Number(r.id);
    return `<div class="panel-card report-item" data-report="${id}">
        <div class="report-head">
            <strong>#${id} · ${escHtml(REPORT_LABELS[r.category] || r.category)}</strong>
            <span class="report-meta">${escHtml(r.status)} · ${timeAgo(r.created_at)}</span>
        </div>
        <div class="report-meta">About: <b>${escHtml(target)}</b> · Room: ${escHtml(r.room_name || '?')}${r.conference_id ? ` #${Number(r.conference_id)}` : ' (deleted)'} · From: ${escHtml(reporter)}</div>
        ${r.message ? `<div class="report-text">${escHtml(r.message)}</div>` : ''}
        ${chat.length ? `<div class="report-quote"><p><em>Chat as shown on the reporter's screen, not verified</em></p>${chat.map(l => `<p><b>${escHtml(l.name)}:</b> ${escHtml(l.text)}</p>`).join('')}</div>` : ''}
        ${r.has_screenshot ? `<button class="btn-sm btn-sm-neutral" data-act="picture">Show picture</button>` : ''}
        ${suspended ? `<div class="report-meta">This account is suspended ${suspendedUntilText(r.target_suspended_until)}.</div>` : ''}
        <div class="report-actions">
            <input class="setting-input" data-note placeholder="Note for yourself" value="${escHtml(r.admin_note || '')}">
            <button class="btn-sm btn-sm-neutral" data-act="reviewed">Mark reviewed</button>
            <button class="btn-sm btn-sm-neutral" data-act="dismissed">Dismiss</button>
            <button class="btn-sm btn-sm-danger" data-act="delete">Delete report</button>
        </div>
        ${r.target_user_id ? `<div class="report-actions">
            ${suspended
                ? `<button class="btn-sm btn-sm-neutral" data-unsuspend="${Number(r.target_user_id)}">Unsuspend</button>`
                : `<select class="setting-input" data-days><option value="7">7 days</option><option value="30">30 days</option><option value="forever">No end</option></select>
                   <input class="setting-input" data-reason placeholder="Reason (the person sees it)">
                   <button class="btn-sm btn-sm-danger" data-act="suspend" data-user="${Number(r.target_user_id)}">Suspend account</button>`}
        </div>` : ''}
        ${r.conference_id ? `<div class="report-actions">
            <button class="btn-sm btn-sm-danger" data-act="close" data-room="${Number(r.conference_id)}">Close room</button>
            <button class="btn-sm btn-sm-neutral" data-act="reopen" data-room="${Number(r.conference_id)}">Reopen room</button>
            <button class="btn-sm btn-sm-neutral" data-act="guests-off" data-room="${Number(r.conference_id)}">Turn off guests</button>
        </div>` : ''}
    </div>`;
}

async function loadReports() {
    const list = document.getElementById('reportList');
    try {
        const status = document.getElementById('reportStatusFilter').value;
        const [data, settings] = await Promise.all([
            reportRequest(`/api/admin/reports?status=${encodeURIComponent(status)}`, 'GET'),
            reportRequest('/api/admin/reports/settings', 'GET')
        ]);
        setReportCount(data.newCount);
        document.getElementById('reportsNotify').value = settings.notifyEmail || '';
        document.getElementById('reportsSub').textContent =
            `What people sent from their calls. Nothing happens by itself. Deleted after ${settings.retentionDays} days.`;
        list.innerHTML = data.reports.length ? data.reports.map(reportCard).join('') : '<div class="panel-card report-item">No reports here</div>';
    } catch (e) {
        list.innerHTML = `<div class="panel-card report-item">${escHtml(e.message)}</div>`;
    }
}

function setReportCount(n) {
    const badge = document.getElementById('reportCount');
    badge.textContent = n;
    badge.hidden = !n;
}

function unsuspend(userId) {
    showConfirmModal('⚠', 'Unsuspend account', `Let user #${userId} sign in again?`, async () => {
        try {
            await reportRequest(`/api/admin/users/${userId}/unsuspend`, 'POST');
            toast('Unsuspended', 'success');
            loadReports();
            loadUsers(state.users.page || 0);
        } catch (e) { toast('Error: ' + e.message, 'error'); }
    });
}

async function onReportClick(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.unsuspend) return unsuspend(Number(button.dataset.unsuspend));
    const card = button.closest('[data-report]');
    const act = button.dataset.act;
    if (!card || !act) return;
    const id = Number(card.dataset.report);
    const done = async (request, message) => {
        try { await request(); toast(message, 'success'); loadReports(); }
        catch (e) { toast('Error: ' + e.message, 'error'); }
    };
    const confirmed = (title, text, request, message) => showConfirmModal('⚠', title, text, () => done(request, message));

    if (act === 'picture') {
        const img = document.createElement('img');
        img.className = 'report-picture';
        img.alt = 'Picture attached to the report';
        img.src = `/api/admin/reports/${id}/screenshot`;
        button.replaceWith(img);
    } else if (act === 'reviewed' || act === 'dismissed') {
        done(() => reportRequest(`/api/admin/reports/${id}`, 'PUT', { status: act, note: card.querySelector('[data-note]').value }), 'Saved');
    } else if (act === 'delete') {
        confirmed('Delete report', `Delete report #${id}?`, () => reportRequest(`/api/admin/reports/${id}`, 'DELETE'), 'Deleted');
    } else if (act === 'suspend') {
        const days = card.querySelector('[data-days]').value;
        const reason = card.querySelector('[data-reason]').value.trim();
        if (!reason) return toast('Write the reason: the person will see it', 'error');
        confirmed('Suspend account', `Suspend user #${button.dataset.user} (${days === 'forever' ? 'no end' : days + ' days'})? Their calls end now.`,
            () => reportRequest(`/api/admin/users/${Number(button.dataset.user)}/suspend`, 'POST',
                { days: days === 'forever' ? null : Number(days), reason }), 'Suspended');
    } else {
        const room = Number(button.dataset.room);
        const text = {
            close: ['Close room', `Close room #${room}? Everybody in it is disconnected.`],
            reopen: ['Reopen room', `Reopen room #${room}?`],
            'guests-off': ['Turn off guests', `Turn off guest access for room #${room}? The host can turn it on again.`]
        }[act];
        confirmed(text[0], text[1], () => reportRequest(`/api/admin/conferences/${room}/${act}`, 'POST'), 'Done');
    }
}

function setupReports() {
    document.getElementById('reportList').addEventListener('click', onReportClick);
    document.querySelector('#usersTable tbody').addEventListener('click', (e) => {
        const button = e.target.closest('[data-unsuspend]');
        if (button) unsuspend(Number(button.dataset.unsuspend));
    });
    document.getElementById('reportStatusFilter').addEventListener('change', loadReports);
    document.getElementById('refreshReports').addEventListener('click', loadReports);
    document.getElementById('saveReportsNotify').addEventListener('click', async () => {
        try {
            await reportRequest('/api/admin/reports/settings', 'PUT', { notifyEmail: document.getElementById('reportsNotify').value.trim() });
            toast('Saved', 'success');
        } catch (e) { toast('Error: ' + e.message, 'error'); }
    });
    reportRequest('/api/admin/reports?status=new&limit=1', 'GET').then(d => setReportCount(d.newCount)).catch(() => {});
    if (location.hash === '#reports') switchTab('reports');   // the link in the notification mail
}
