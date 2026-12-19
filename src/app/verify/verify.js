// /verify/: download the manifest and every public frontend file from this origin, hash them
// in the browser and compare. Only our own origin is contacted (see the CSP).
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const card = $('vCard');
    const REPO_COMMIT_URL = 'https://github.com/axl214v/meetify/commit/';
    const CONCURRENCY = 6;

    const hex = (buf) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    const sha256 = async (buf) => hex(await crypto.subtle.digest('SHA-256', buf));
    const fmtSize = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
    const urlOf = (p) => '/' + p.split('/').map(encodeURIComponent).join('/');

    function setState(state, headline) {
        card.dataset.state = state;
        card.setAttribute('aria-busy', state === 'loading' || state === 'checking' ? 'true' : 'false');
        $('vHeadline').textContent = headline;
    }

    function setDetail(manifest, manifestHash) {
        const d = $('vDetail');
        d.textContent = '';
        const add = (label, node) => {
            const line = document.createElement('div');
            line.appendChild(document.createTextNode(label + ' '));
            line.appendChild(node);
            d.appendChild(line);
        };
        const code = (text) => { const c = document.createElement('code'); c.textContent = text; return c; };
        add(t('Release'), code(manifest.version));
        const link = document.createElement('a');
        link.href = REPO_COMMIT_URL + encodeURIComponent(manifest.commit);
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = String(manifest.commit).slice(0, 12);
        add(t('Commit'), link);
        add(t('Manifest SHA-256'), code(manifestHash));
    }

    function showProblems(problems) {
        const ul = $('vProblems');
        ul.textContent = '';
        for (const p of problems) {
            const li = document.createElement('li');
            const name = document.createElement('strong');
            name.textContent = p.path;
            li.appendChild(name);
            li.appendChild(document.createTextNode(' — ' + p.detail));
            ul.appendChild(li);
        }
        ul.hidden = problems.length === 0;
    }

    function showRows(files, results) {
        const body = $('vRows');
        body.textContent = '';
        for (const f of files) {
            const tr = document.createElement('tr');
            const td1 = document.createElement('td'); td1.textContent = f.path;
            const td2 = document.createElement('td'); td2.textContent = fmtSize(f.size);
            const td3 = document.createElement('td');
            const r = results.get(f.path);
            td3.textContent = r && r.ok ? t('matches') : t('differs');
            td3.className = r && r.ok ? 'r-ok' : 'r-bad';
            tr.append(td1, td2, td3);
            body.appendChild(tr);
        }
        $('vAllSummary').textContent = t('All {n} files', { n: files.length });
        $('vAll').hidden = false;
    }

    async function run() {
        $('vRun').hidden = true;
        $('vProblems').hidden = true;
        $('vAll').hidden = true;
        $('vAdminNote').hidden = true;
        $('vBar').hidden = true;
        $('vDetail').textContent = '';
        setState('loading', t('Loading the list of files…'));

        let manifest, manifestHash;
        try {
            const res = await fetch('/verify/manifest.json', { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const raw = await res.arrayBuffer();
            manifestHash = await sha256(raw);
            manifest = JSON.parse(new TextDecoder().decode(raw));
            if (!manifest || !Array.isArray(manifest.files)) throw new Error('not a manifest');
        } catch (e) {
            setState('error', t('The list of files could not be loaded.'));
            $('vDetail').textContent = t('Reason: {reason}. Check your connection and try again.', { reason: e.message });
            $('vRun').hidden = false;
            return;
        }
        if (!(window.crypto && crypto.subtle)) {
            setState('error', t('Your browser cannot compute hashes here.'));
            $('vDetail').textContent = t('This page needs a secure connection (https) and a current browser. You can use the script described below instead.');
            return;
        }

        setDetail(manifest, manifestHash);
        const files = manifest.files.filter(f => f.access === 'public');
        const adminCount = manifest.files.length - files.length;
        const results = new Map();
        const problems = [];
        let done = 0, next = 0;
        $('vBar').hidden = false;
        setState('checking', t('Checking {done} of {total} files…', { done: 0, total: files.length }));

        async function worker() {
            while (next < files.length) {
                const f = files[next++];
                try {
                    const res = await fetch(urlOf(f.path), { cache: 'no-store', redirect: 'manual' });
                    if (res.status !== 200) {
                        results.set(f.path, { ok: false });
                        problems.push({ path: f.path, detail: t('the site answered HTTP {status} instead of the file', { status: res.status || 'redirect' }) });
                    } else {
                        const buf = await res.arrayBuffer();
                        const got = await sha256(buf);
                        const ok = got === f.sha256;
                        results.set(f.path, { ok });
                        if (!ok) {
                            const sizeNote = buf.byteLength !== f.size
                                ? t('size {got} B, expected {want} B (something may rewrite files on the way)', { got: buf.byteLength, want: f.size })
                                : t('same size, different content');
                            problems.push({ path: f.path, detail: t('{note}; hash {got}…, expected {want}…', { note: sizeNote, got: got.slice(0, 12), want: f.sha256.slice(0, 12) }) });
                        }
                    }
                } catch (e) {
                    results.set(f.path, { ok: false });
                    problems.push({ path: f.path, detail: t('could not be downloaded ({reason})', { reason: e.message }) });
                }
                done++;
                $('vBarFill').style.width = `${Math.round((done / files.length) * 100)}%`;
                $('vHeadline').textContent = t('Checking {done} of {total} files…', { done, total: files.length });
            }
        }
        await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));
        problems.sort((a, b) => (a.path < b.path ? -1 : 1));

        $('vBar').hidden = true;
        showProblems(problems);
        showRows(files, results);
        if (adminCount > 0) {
            $('vAdminNote').textContent = t('{n} files of the admin area are behind a login and are not checked here. Their hashes are in the list.', { n: adminCount });
            $('vAdminNote').hidden = false;
        }
        if (problems.length === 0) {
            setState('ok', t('All {n} files match release {version}.', { n: files.length, version: manifest.version }));
        } else {
            setState('bad', t('{bad} of {total} files differ from the published list.', { bad: problems.length, total: files.length }));
            $('vAll').open = false;
        }
        $('vRun').hidden = false;
    }

    $('vRun').addEventListener('click', run);
    run();
})();
