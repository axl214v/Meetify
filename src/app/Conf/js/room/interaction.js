// Room page: raised hands, reactions and keyboard shortcuts.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// ============================================================
// Raised hands, reactions, keyboard shortcuts
// ============================================================

const isMe = (userId) => String(userId) === String(currentUser?.id);

/** Show the hand badges on the tiles, the button state and the count on the participants button. */
function refreshHands() {
    document.querySelectorAll('.video-container .hand-badge').forEach(badge => {
        const tile = badge.closest('.video-container');
        const uid = tile.id === 'localVideoContainer' ? String(currentUser?.id) : tile.dataset.userId;
        badge.hidden = !raisedHands.has(String(uid));
    });
    const mine = raisedHands.has(String(currentUser?.id));
    const text = document.getElementById('handBtnText');
    if (text) text.textContent = mine ? t('Lower hand (H)') : t('Raise hand (H)');
    document.getElementById('reactBtn')?.classList.toggle('active', mine);

    const count = document.getElementById('handCount');
    if (count) {
        const panelOpen = document.getElementById('participantsSidebar')?.classList.contains('open');
        const n = raisedHands.size + waitingPeople.length;
        count.textContent = String(n);
        count.title = waitingPeople.length ? t('Raised hands and people waiting') : t('Raised hands');
        count.style.display = n > 0 && !panelOpen ? 'flex' : 'none';
    }
    if (lastParticipants.length) renderParticipants(lastParticipants);
}

function toggleHand() {
    if (!socket) return;
    socket.emit(raisedHands.has(String(currentUser?.id)) ? 'hand-lower' : 'hand-raise');
}

/** A reaction floats over the sender's tile for 3 seconds (at most 3 at once per tile). */
function showReaction(userId, reaction) {
    if (!REACTION_LABELS[reaction]) return;
    const tile = isMe(userId) ? document.getElementById('localVideoContainer') : document.getElementById(`video-${userId}`);
    if (!tile) return;
    const floats = tile.querySelectorAll('.reaction-float');
    if (floats.length >= 3) floats[0].remove();
    const el = document.createElement('div');
    el.className = 'reaction-float';
    el.dataset.kind = reaction;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', REACTION_LABELS[reaction]);
    el.innerHTML = Icons.reaction(reaction, 26);
    tile.appendChild(el);
    setTimeout(() => el.remove(), 3000);
}

function closeReactMenu() {
    const menu = document.getElementById('reactMenu');
    if (!menu || !menu.classList.contains('open')) return;
    menu.classList.remove('open');
    document.getElementById('reactBtn')?.setAttribute('aria-expanded', 'false');
}

function toggleReactMenu(forceOpen) {
    const menu = document.getElementById('reactMenu');
    const open = forceOpen === undefined ? !menu.classList.contains('open') : forceOpen;
    document.getElementById('videoMenu')?.classList.remove('open');
    menu.classList.toggle('open', open);
    document.getElementById('reactBtn').setAttribute('aria-expanded', String(open));
    if (open) document.getElementById('handBtn').focus();
}

function setupReactions() {
    const $ = (id) => document.getElementById(id);
    $('reactBtn').innerHTML = Icons.reaction('laugh', 20);
    $('handBtnIcon').innerHTML = Icons.hand;
    $('localHandBadge').innerHTML = Icons.handSmall;

    const grid = $('reactGrid');
    for (const kind of Object.keys(REACTION_LABELS)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'react-btn';
        b.setAttribute('role', 'menuitem');
        b.setAttribute('aria-label', REACTION_LABELS[kind]);
        b.title = REACTION_LABELS[kind];
        b.innerHTML = Icons.reaction(kind, 22);
        b.addEventListener('click', (e) => {
            e.stopPropagation();
            socket?.emit('reaction', { reaction: kind });
            closeReactMenu();
        });
        grid.appendChild(b);
    }
    $('handBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleHand(); closeReactMenu(); });
    $('reactBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleReactMenu(); });
    $('reactMenu').addEventListener('click', (e) => e.stopPropagation());
    $('reportBtn').addEventListener('click', () => { closeReactMenu(); openReport(null, null); });
    document.addEventListener('click', closeReactMenu);

    // a moderator lowers somebody's hand from the participants list (no inline handler)
    $('participantsList').addEventListener('click', (e) => {
        const lower = e.target.closest('[data-lower-hand]');
        if (lower) {
            closeAllModMenus();
            socket?.emit('hand-lower', { targetUserId: lower.dataset.lowerHand });
            return;
        }
        const btn = e.target.closest('[data-mod]');
        if (!btn) return;
        const uid = btn.dataset.uid;
        switch (btn.dataset.mod) {
            case 'menu': toggleModMenu(btn, uid); break;
            case 'audio': case 'video': case 'screen': hostForceMute(uid, btn.dataset.mod); break;
            case 'chat-ban': hostChatBan(uid, true); break;
            case 'chat-unban': hostChatBan(uid, false); break;
            case 'promote': hostPromoteCoHost(uid); break;
            case 'demote': hostDemoteCoHost(uid); break;
            case 'stop-rec': closeAllModMenus(); socket?.emit('host:stop-recording', { targetUserId: uid }); break;
            case 'kick': hostKick(uid, btn.dataset.name || 'this person'); break;
            case 'report': closeAllModMenus(); openReport(uid, btn.dataset.name); break;
            case 'kick-report': hostKickAndReport(uid, btn.dataset.name); break;
            case 'block': hostBlock(uid, btn.dataset.name); break;
        }
    });
}

// ---- Keyboard shortcuts ----------------------------------------------------

let shortcutsReturnFocus = null;

function openShortcuts() {
    shortcutsReturnFocus = document.activeElement;
    closeReactMenu();
    document.getElementById('videoMenu')?.classList.remove('open');
    document.getElementById('shortcutsPanel').hidden = false;
    document.getElementById('shortcutsClose').focus();
}

function closeShortcuts() {
    const panel = document.getElementById('shortcutsPanel');
    if (panel.hidden) return;
    panel.hidden = true;
    if (shortcutsReturnFocus && document.contains(shortcutsReturnFocus)) shortcutsReturnFocus.focus();
    shortcutsReturnFocus = null;
}

function releasePushToTalk() {
    if (!pttActive) return;
    pttActive = false;
    setMicEnabled(false);
}

function setupShortcuts() {
    const closeBtn = document.getElementById('shortcutsClose');
    closeBtn.innerHTML = Icons.close;
    closeBtn.addEventListener('click', closeShortcuts);
    document.getElementById('shortcutsPanel').addEventListener('click', (e) => {
        if (e.target.id === 'shortcutsPanel') closeShortcuts();
    });

    const typing = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
    const dialogOpen = () => !!document.querySelector('.mf-backdrop') ||
        document.getElementById('secPanel')?.classList.contains('open');

    document.addEventListener('keydown', (e) => {
        if (leaving || document.body.classList.contains('in-lobby') || document.body.classList.contains('waiting')) return;
        if (window.Report?.isOpen()) {                 // the dialog owns the keyboard
            if (e.key === 'Escape') window.Report.close();
            return;
        }
        if (e.key === 'Escape') {
            closeShortcuts();
            closeReactMenu();
            document.getElementById('videoMenu')?.classList.remove('open');
            return;
        }
        // Space held for push-to-talk repeats: it must not scroll the page or reach anything else
        if (e.repeat && pttActive && (e.key === ' ' || e.key === 'Spacebar')) { e.preventDefault(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || typing(e.target) || dialogOpen()) return;

        const panelOpen = !document.getElementById('shortcutsPanel').hidden;
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

        if (panelOpen) {                       // while the list is open only "?" (close) works
            if (key === '?') { e.preventDefault(); closeShortcuts(); }
            return;
        }
        if (key === ' ' || key === 'Spacebar') {
            // push-to-talk; a focused button or link keeps its own Space behaviour
            if (/^(BUTTON|A|SUMMARY)$/.test(e.target.tagName) || e.target.getAttribute?.('role') === 'button') return;
            if (!isAudioEnabled && localStream?.getAudioTracks().length) {
                e.preventDefault();
                pttActive = true;
                setMicEnabled(true);
            }
            return;
        }
        const run = {
            m: () => toggleMicrophone(),
            v: () => toggleCamera(),
            s: () => toggleScreenShare(),
            c: () => document.getElementById('toggleChat').click(),
            p: () => document.getElementById('toggleParticipants').click(),
            h: () => toggleHand(),
            r: () => toggleReactMenu(),
            '?': () => openShortcuts()
        }[key];
        if (run) { e.preventDefault(); run(); }
    });

    document.addEventListener('keyup', (e) => {
        if ((e.key === ' ' || e.key === 'Spacebar') && pttActive) { e.preventDefault(); releasePushToTalk(); }
    });
    window.addEventListener('blur', releasePushToTalk);
    document.addEventListener('visibilitychange', () => { if (document.hidden) releasePushToTalk(); });
}
