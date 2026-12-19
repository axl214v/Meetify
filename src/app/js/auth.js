// ============================================
// auth.js — Login page logic
// ============================================

const API_BASE = window.location.origin;

// ============================================
// Show inline message instead of alert()
// ============================================

function showMsg(message, type = 'error') {
    const el = document.getElementById('authMessage');
    if (!el) return;
    el.textContent = message;
    el.className = `auth-message ${type}`;
}

function clearMsg() {
    const el = document.getElementById('authMessage');
    if (el) el.className = 'auth-message';
}

// ============================================
// Redirect if already logged in
// ============================================

// Where to go after sign-in: only same-origin join links (by number or short /r/<code>), anything else falls back to the list.
function getNextUrl() {
    const next = new URLSearchParams(window.location.search).get('next') || '';
    const ok = /^\/Conf\/pages\/conf_join\.html\?id=\d+$/.test(next) || /^\/r\/[a-zA-Z0-9-]{1,32}$/.test(next);
    return ok ? next : '/Conf/pages/conf.html';
}

async function checkAuthentication() {
    try {
        const response = await fetch(`${API_BASE}/api/auth/me`, {
            method: 'GET',
            credentials: 'include'
        });
        if (response.ok) {
            window.location.href = getNextUrl();
        }
    } catch (error) {
        console.error('Auth check failed:', error);
    }
}

checkAuthentication();

// ============================================
// Login form handler
// ============================================

document.getElementById('submit')?.addEventListener('click', async function (e) {
    e.preventDefault();
    clearMsg();

    const submitButton = document.getElementById('submit');
    const emailInput    = document.getElementById('email');
    const passwordInput = document.getElementById('password');

    const email    = emailInput.value.trim();
    const password = passwordInput.value.trim();

    // Reset states
    emailInput.classList.remove('error', 'success');
    passwordInput.classList.remove('error', 'success');

    // Validation
    if (!email || !password) {
        showMsg(t('Please fill in all required fields.'));
        if (!email)    emailInput.classList.add('error');
        if (!password) passwordInput.classList.add('error');
        return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        showMsg(t('Please enter a valid email address.'));
        emailInput.classList.add('error');
        return;
    }

    // Loading state
    submitButton.disabled = true;
    submitButton.classList.add('loading');
    const originalText = submitButton.textContent;
    submitButton.textContent = t('Signing in...');

    try {
        const response = await fetch(`${API_BASE}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email, password, lang: I18n.lang })
        });

        if (response.status === 200) {
            emailInput.classList.add('success');
            passwordInput.classList.add('success');
            showMsg(t('Success! Redirecting...'), 'success');

            setTimeout(() => {
                window.location.href = getNextUrl();
            }, 400);

        } else if (response.status === 401) {
            showMsg(t('Invalid email or password.'));
            passwordInput.classList.add('error');
        } else if (response.status === 403) {
            // a suspended account is told why, until when and where to appeal
            const d = await response.json().catch(() => ({}));
            if (!d.suspended) { showMsg(t('Server error. Please try again later.')); return; }
            const values = { date: new Date(d.until).toLocaleDateString(), reason: d.suspensionReason || '', contact: d.contact };
            showMsg(new Date(d.until).getFullYear() >= 9999
                ? t('Your account is suspended. Reason: {reason}. Questions: {contact}', values)
                : t('Your account is suspended until {date}. Reason: {reason}. Questions: {contact}', values));
        } else {
            showMsg(t('Server error. Please try again later.'));
        }

    } catch (err) {
        console.error('Login request failed:', err);
        showMsg(t('Network error. Please check your connection.'));
    } finally {
        submitButton.disabled = false;
        submitButton.classList.remove('loading');
        submitButton.textContent = originalText;
    }
});

// ============================================
// Navigation
// ============================================

document.getElementById('authb')?.addEventListener('click', () => {
    window.location.href = '/auth/Reg.html';
});

document.getElementById('reset')?.addEventListener('click', () => {
    window.location.href = '/auth/resetpass.html';
});

document.getElementById('password')?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') document.getElementById('submit')?.click();
});
// Keep ?next= when switching between sign-in and sign-up
// after the translation layer has had its turn at the page (it rewrites link texts that contain links)
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('a[href="/auth/Reg.html"]').forEach(a => { a.href += window.location.search; });
});
