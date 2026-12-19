// ============================================
// reg.js — Registration page logic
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
// Validation helpers
// ============================================

function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePassword(password) {
    return password.length >= 8 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);
}

function validateName(name) {
    return name.length >= 2 && /^[A-Za-zА-Яа-яЁё\s]+$/.test(name);
}

// ============================================
// Registration form handler
// ============================================

document.getElementById('submit')?.addEventListener('click', async function (e) {
    e.preventDefault();
    clearMsg();

    const submitButton  = document.getElementById('submit');
    const nameInput     = document.getElementById('name');
    const emailInput    = document.getElementById('email');
    const passwordInput = document.getElementById('password');

    const name     = nameInput.value.trim();
    const email    = emailInput.value.trim();
    const password = passwordInput.value.trim();
    const ageConsent = document.getElementById('ageConsent')?.checked;
    const consent    = document.getElementById('consent')?.checked;

    // Reset states
    nameInput.classList.remove('error', 'success');
    emailInput.classList.remove('error', 'success');
    passwordInput.classList.remove('error', 'success');
    document.getElementById('ageConsent')?.closest('.consent')?.classList.remove('consent-error');
    document.getElementById('consent')?.closest('.consent')?.classList.remove('consent-error');

    // Validation
    if (!name || !email || !password) {
        showMsg(t('Please fill in all required fields.'));
        if (!name)     nameInput.classList.add('error');
        if (!email)    emailInput.classList.add('error');
        if (!password) passwordInput.classList.add('error');
        return;
    }

    if (!ageConsent) {
        showMsg(t('You must be at least 16 years old to register.'));
        document.getElementById('ageConsent')?.closest('.consent')?.classList.add('consent-error');
        return;
    }

    if (!consent) {
        showMsg(t('Please agree to the Terms of Service and Privacy Policy.'));
        document.getElementById('consent')?.closest('.consent')?.classList.add('consent-error');
        return;
    }

    if (!validateName(name)) {
        showMsg(t('Name must be at least 2 characters and contain only letters.'));
        nameInput.classList.add('error');
        return;
    }

    if (!validateEmail(email)) {
        showMsg(t('Please enter a valid email address.'));
        emailInput.classList.add('error');
        return;
    }

    if (!validatePassword(password)) {
        showMsg(t('Password must be at least 8 characters and contain letters and numbers.'));
        passwordInput.classList.add('error');
        return;
    }

    // Loading state
    submitButton.disabled = true;
    submitButton.classList.add('loading');
    const originalText = submitButton.textContent;
    submitButton.textContent = t('Creating account...');

    try {
        const response = await fetch(`${API_BASE}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ name, email, password, lang: I18n.lang })
        });

        const result = await response.json();

        if (response.ok) {
            nameInput.classList.add('success');
            emailInput.classList.add('success');
            passwordInput.classList.add('success');
            showMsg(t('Account created! Redirecting to login...'), 'success');

            setTimeout(() => {
                window.location.href = '/auth/Auth.html' + window.location.search;
            }, 1000);

        } else {
            // Handle specific errors
            let errorMessage = result.message ? t(result.message) : t('Server error. Please try again.');

            if (errorMessage.toLowerCase().includes('email') ||
                errorMessage.toLowerCase().includes('exists')) {
                errorMessage = t('This email is already registered.');
                emailInput.classList.add('error');
            }

            showMsg(errorMessage);
        }

    } catch (err) {
        console.error('Registration request failed:', err);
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
    window.location.href = '/auth/Auth.html' + window.location.search;
});
// Keep ?next= when switching between sign-in and sign-up
// after the translation layer has had its turn at the page (it rewrites link texts that contain links)
document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('a[href="/auth/Auth.html"]').forEach(a => { a.href += window.location.search; });
});

document.getElementById('password')?.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') document.getElementById('submit')?.click();
});

// ============================================
// Real-time password strength
// ============================================

document.getElementById('password')?.addEventListener('input', function () {
    const password = this.value;
    const el = document.getElementById('password-strength');
    if (!el) return;

    if (!password) { el.textContent = ''; return; }

    let score = 0;
    if (password.length >= 8)             score++;
    if (password.length >= 12)            score++;
    if (/[A-Z]/.test(password))           score++;
    if (/[0-9]/.test(password))           score++;
    if (/[^A-Za-z0-9]/.test(password))   score++;

    const levels = [
        { label: t('Too short'),    color: 'var(--danger)' },
        { label: t('Weak'),         color: 'var(--danger)' },
        { label: t('Fair'),         color: 'var(--warning)' },
        { label: t('Good'),         color: 'var(--success)' },
        { label: t('Strong'),       color: 'var(--success)' },
        { label: t('Very strong'),  color: 'var(--accent-text)' }
    ];

    const level = levels[Math.min(score, 5)];
    el.textContent = level.label;
    el.style.color = level.color;
});

// Real-time email validation
document.getElementById('email')?.addEventListener('blur', function () {
    const email = this.value.trim();
    if (email && !validateEmail(email)) {
        this.classList.add('error');
    } else if (email) {
        this.classList.remove('error');
    }
});