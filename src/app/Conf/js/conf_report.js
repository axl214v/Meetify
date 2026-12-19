// The report dialog of the room (window.Report). We cannot see or hear calls, so a report holds only
// what the person sees here before pressing Send: a category, a text, and if they choose, the last chat
// lines from their own screen and one picture. Everything is put into the page as text, never as HTML.
(function () {
    'use strict';

    const CATEGORIES = [
        ['harassment', () => t('Harassment or bullying')],
        ['hate', () => t('Hate speech')],
        ['sexual', () => t('Sexual content')],
        ['violence', () => t('Violence or threats')],
        ['fraud', () => t('Fraud or a scam')],
        ['spam', () => t('Spam')],
        ['other', () => t('Something else')]
    ];
    const MAX_BYTES = 780 * 1024;   // the server takes 800 KB

    let dialog = null, returnFocus = null;

    function el(tag, attrs = {}, ...children) {
        const node = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (v === false || v == null) continue;
            node.setAttribute(k, v === true ? '' : v);
        }
        node.append(...children.filter(c => c != null));
        return node;
    }

    // Any picture becomes a JPEG small enough to send (this also drops its metadata)
    async function shrink(blob) {
        const bitmap = await createImageBitmap(blob);
        const canvas = el('canvas');
        let width = Math.min(bitmap.width, 1280), quality = 0.82, out;
        for (let i = 0; i < 6; i++) {
            canvas.width = width;
            canvas.height = Math.round(bitmap.height * width / bitmap.width);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            out = await new Promise(r => canvas.toBlob(r, 'image/jpeg', quality));
            if (out && out.size <= MAX_BYTES) return out;
            width = Math.round(width * 0.8);
            quality -= 0.07;
        }
        throw new Error('too large');
    }

    function close() {
        if (!dialog) return;
        dialog.cleanup();
        dialog.node.remove();
        dialog = null;
        if (returnFocus && document.contains(returnFocus)) returnFocus.focus();
    }

    function open(opts) {
        close();
        returnFocus = document.activeElement;
        let picture = null, pictureUrl = null;

        const category = el('select', { id: 'reportCategory' },
            el('option', { value: '' }, t('Choose…')),
            ...CATEGORIES.map(([value, label]) => el('option', { value }, label())));
        const message = el('textarea', { id: 'reportMessage', maxlength: '2000' });

        const lines = opts.chatLines();
        const chatBox = el('input', { type: 'checkbox', id: 'reportChat' });
        const chatList = el('div', { class: 'report-chat', hidden: true },
            ...lines.map(l => el('p', {}, `${l.name}: ${l.text}`)));
        chatBox.addEventListener('change', () => { chatList.hidden = !chatBox.checked; });

        const preview = el('img', { class: 'report-shot', alt: t('Picture that will be sent'), hidden: true });
        const remove = el('button', { type: 'button', class: 'report-btn', hidden: true }, t('Remove picture'));
        const error = el('p', { class: 'report-error', role: 'alert' });

        const setPicture = (blob) => {
            if (pictureUrl) URL.revokeObjectURL(pictureUrl);
            picture = blob;
            pictureUrl = blob ? URL.createObjectURL(blob) : null;
            preview.hidden = remove.hidden = !blob;
            if (blob) preview.src = pictureUrl;
        };
        const useImage = async (get) => {
            error.textContent = '';
            try { setPicture(await shrink(await get())); }
            catch { error.textContent = t('This picture cannot be used.'); }
        };
        const take = el('button', { type: 'button', class: 'report-btn' }, t('Take a picture of the call'));
        take.addEventListener('click', () => useImage(opts.frame));
        const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
        const choose = el('button', { type: 'button', class: 'report-btn' }, t('Choose an image'));
        choose.addEventListener('click', () => file.click());
        file.addEventListener('change', () => { if (file.files[0]) useImage(async () => file.files[0]); });
        remove.addEventListener('click', () => setPicture(null));

        const cancel = el('button', { type: 'button', class: 'report-btn' }, t('Cancel'));
        cancel.addEventListener('click', close);
        const sendBtn = el('button', { type: 'submit', class: 'report-btn primary' }, t('Send report'));

        const title = opts.targetName ? t('Report {name}', { name: opts.targetName }) : t('Report this room');
        const form = el('form', { class: 'shortcuts-card report-card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'reportTitle', novalidate: true },
            el('div', { class: 'shortcuts-head' }, el('h2', { id: 'reportTitle' }, title)),
            el('label', { for: 'reportCategory' }, t('What happened?')), category,
            el('label', { for: 'reportMessage' }, t('Details (optional)')), message,
            lines.length ? el('label', { class: 'report-check' }, chatBox, t('Attach the last chat messages from my screen')) : null,
            lines.length ? chatList : null,
            el('label', {}, t('Picture (optional)')),
            el('div', { class: 'report-row' }, take, choose, remove),
            file, preview,
            el('p', { class: 'report-note' }, t('We cannot see or hear your call. We only know what you send here.'), ' ',
                el('a', { href: '/legal/safety.html', target: '_blank', rel: 'noopener' }, t('Safety and abuse'))),
            error,
            el('div', { class: 'report-row end' }, cancel, sendBtn));

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            error.textContent = '';
            if (!category.value) { error.textContent = t('Choose what happened.'); category.focus(); return; }
            const body = new FormData();
            body.append('conferenceId', opts.conferenceId);
            if (opts.targetUserId) body.append('targetUserId', opts.targetUserId);
            body.append('category', category.value);
            body.append('message', message.value);
            if (chatBox.checked) body.append('chat', JSON.stringify(lines));
            if (picture) body.append('screenshot', picture, 'picture.jpg');
            sendBtn.disabled = true;
            try {
                const res = await fetch('/api/reports', { method: 'POST', headers: opts.headers, credentials: 'include', body });
                if (res.ok) { close(); opts.onSent(); return; }
                error.textContent = res.status === 429
                    ? t('Too many reports. Please try again later.')
                    : t('Could not send the report. Please try again.');
            } catch {
                error.textContent = t('Could not send the report. Please try again.');
            }
            sendBtn.disabled = false;
        });

        const backdrop = el('div', { class: 'shortcuts-backdrop', id: 'reportPanel' }, form);
        document.body.appendChild(backdrop);
        dialog = { node: backdrop, cleanup: () => { if (pictureUrl) URL.revokeObjectURL(pictureUrl); } };
        category.focus();
    }

    window.Report = { open, close, isOpen: () => !!dialog };
}());
