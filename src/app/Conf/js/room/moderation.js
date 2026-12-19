// Room page: lock, waiting room and the participant list.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// ---- Lock and waiting room -------------------------------------------------

function showWaitRoom(moderatorPresent) {
    const video = document.getElementById('waitVideo');
    if (video && localStream && video.srcObject !== localStream) video.srcObject = localStream;
    document.getElementById('waitText').textContent = moderatorPresent
        ? t('You will join as soon as you are admitted. Nothing is sent until then.')
        : t('Nobody who can let you in is here yet. You will join as soon as the host arrives.');
    document.body.classList.add('waiting');
}

function hideWaitRoom() {
    if (!document.body.classList.contains('waiting')) return;
    document.body.classList.remove('waiting');
    const video = document.getElementById('waitVideo');
    if (video) video.srcObject = null;
}

function setLocked(locked) {
    roomLocked = locked === true;
    const mark = document.getElementById('lockMark');
    if (mark) { mark.innerHTML = Icons.lock; mark.hidden = !roomLocked; }
    updateModControls();
}

function setWaiting(list, notify) {
    waitingPeople = isModerator() && Array.isArray(list) ? list : [];
    const ids = new Set(waitingPeople.map(w => String(w.userId)));
    for (const id of Array.from(notifiedWaiting)) if (!ids.has(id)) notifiedWaiting.delete(id);
    for (const w of waitingPeople) {
        if (notifiedWaiting.has(String(w.userId))) continue;
        notifiedWaiting.add(String(w.userId));
        if (notify) showNotification(t('{name} is waiting to join', { name: w.userName }), 'info');
    }
    renderWaiting();
}

function renderWaiting() {
    const block = document.getElementById('waitingBlock');
    if (!block) return;
    block.hidden = waitingPeople.length === 0;
    block.replaceChildren();
    if (waitingPeople.length) {
        const head = document.createElement('div');
        head.className = 'waiting-head';
        const title = document.createElement('span');
        title.textContent = t('Waiting ({n})', { n: waitingPeople.length });
        head.appendChild(title);
        if (waitingPeople.length > 1) head.appendChild(waitButton(t('Admit all'), 'admit-all', '', true));
        block.appendChild(head);
        for (const w of waitingPeople) {
            const row = document.createElement('div');
            row.className = 'waiting-item';
            const name = document.createElement('span');
            name.className = 'wname';
            name.textContent = w.userName;
            row.append(name, waitButton(t('Admit'), 'admit', w.userId, true), waitButton(t('Deny'), 'deny', w.userId, false));
            block.appendChild(row);
        }
    }
    refreshHands();
}

function waitButton(label, action, uid, primary) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wait-btn' + (primary ? ' primary' : '');
    b.dataset.wait = action;
    if (uid !== '') b.dataset.uid = String(uid);
    b.textContent = label;
    return b;
}

function updateModControls() {
    const report = document.getElementById('reportBtn');
    if (report) report.hidden = isHost;          // nobody reports their own room
    const box = document.getElementById('modControls');
    if (!box) return;
    box.hidden = !isModerator();
    const lock = document.getElementById('lockSwitch');
    lock.setAttribute('aria-checked', String(roomLocked));
    const ws = document.getElementById('waitingSwitch');
    ws.hidden = !isHost;
    ws.setAttribute('aria-checked', String(waitingRoomOn));
}

async function setWaitingRoomSetting(on) {
    try {
        const res = await fetch(`${API_BASE}/api/conferences/${conferenceId}`, {
            method: 'PUT', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ waitingRoom: on })
        });
        if (!res.ok) throw new Error('failed');
    } catch {
        showNotification(t('Could not change the waiting room setting.'), 'error');
    }
}

function setupWaitingRoom() {
    document.getElementById('lockSwitch').addEventListener('click', () => {
        socket?.emit('host:lock', { locked: !roomLocked });
    });
    document.getElementById('waitingSwitch').addEventListener('click', () => setWaitingRoomSetting(!waitingRoomOn));
    document.getElementById('waitingBlock').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-wait]');
        if (!btn) return;
        if (btn.dataset.wait === 'admit-all') socket?.emit('host:admit', { all: true });
        else if (btn.dataset.wait === 'admit') socket?.emit('host:admit', { userId: btn.dataset.uid });
        else if (btn.dataset.wait === 'deny') socket?.emit('host:deny', { userId: btn.dataset.uid });
    });
    document.getElementById('busyRetry').addEventListener('click', () => {
        // hidden again only by an answer: still full means the same screen stays
        if (socket?.connected) sendJoin();
        else socket?.connect();
    });
    document.getElementById('busyLeave').addEventListener('click', () => {
        leaving = true;
        socket?.disconnect();
        window.location.href = homeUrl();
    });
    document.getElementById('waitLeave').addEventListener('click', () => {
        leaving = true;
        socket?.emit('leave-conference');
        if (socket) socket.disconnect();
        if (localStream) localStream.getTracks().forEach(t => t.stop());
        window.location.href = homeUrl();
    });
}

function renderParticipants(participants) {
    const participantsList = document.getElementById('participantsList');

    if (participants.length === 0) {
        participantsList.innerHTML = '<p style="color:var(--room-muted);text-align:center;padding:2rem;font-size:0.88rem;">' + t('No participants yet') + '</p>';
        return;
    }

    // only people who are in the call: a member who waits at the door or is still in the lobby is not listed
    if (joinedConference) participants = participants.filter(p => isMe(p.user_id || p.userId) || roomMembers.has(String(p.user_id || p.userId)));

    // raised hands first (the order of everybody else stays)
    const handUp = (p) => raisedHands.has(String(p.user_id || p.userId));
    participants = participants.slice().sort((a, b) => Number(handUp(b)) - Number(handUp(a)));

    participantsList.innerHTML = participants.map(p => {
        const uid = p.user_id || p.userId;
        const isHandUp = raisedHands.has(String(uid));
        const name = p.username || p.userName || t('Unknown');
        const initials = getInitials(name);
        const isParticipantHost = !!(p.is_host || p.isHost);
        const isCoHost = coHosts.has(uid);
        const isChatBanned = chatBanned.has(uid);
        const isSelf = uid === currentUser?.id;
        const canActOn = isModerator() && !isSelf && !isParticipantHost && (isHost || !isCoHost);
        const canManageCoHost = isHost && !isSelf && !isParticipantHost && !p.guest;

        const badges = [
            isParticipantHost ? `<span class="pbadge" title="${t('Host')}">${Icons.crown}</span>` : '',
            isCoHost && !isParticipantHost ? `<span class="pbadge" title="${t('Co-host')}">${Icons.shield}</span>` : '',
            isChatBanned ? `<span class="pbadge pbadge-text" title="${t('Muted in chat')}">${t('chat off')}</span>` : '',
            isHandUp ? `<span class="pbadge" title="${t('Hand raised')}">${Icons.handSmall}</span>` : ''
        ].filter(Boolean).join('');

        const avatarHtml = p.avatar_url
            ? `<img class="participant-avatar-img" src="${escapeHtml(p.avatar_url)}" alt="${escapeHtml(name)}">`
            : `<div class="participant-avatar-initials" style="background:${stringToColor(name)}">${escapeHtml(initials)}</div>`;

        // No inline handlers: names and ids travel in data attributes, one listener on the list acts on them
        const idAttr = escapeHtml(String(uid));
        const menuLabel = canActOn ? t('Moderation options') : t('More options');
        const reportItem = `<button data-mod="report" data-uid="${idAttr}" data-name="${escapeHtml(name)}">${t('Report')}</button>`;
        const modItems = !canActOn ? '' : `
                    ${isHandUp ? `<button data-lower-hand="${idAttr}">${t('Lower hand')}</button>` : ''}
                    ${recordingUsers.has(String(uid)) ? `<button data-mod="stop-rec" data-uid="${idAttr}">${t('Stop their recording')}</button>` : ''}
                    <button data-mod="audio" data-uid="${idAttr}">${t('Mute mic')}</button>
                    <button data-mod="video" data-uid="${idAttr}">${t('Turn off camera')}</button>
                    <button data-mod="screen" data-uid="${idAttr}">${t('Stop screen share')}</button>
                    <button data-mod="${isChatBanned ? 'chat-unban' : 'chat-ban'}" data-uid="${idAttr}">${isChatBanned ? t('Unban chat') : t('Ban from chat')}</button>
                    ${canManageCoHost ? `<button data-mod="${isCoHost ? 'demote' : 'promote'}" data-uid="${idAttr}">${isCoHost ? t('Remove co-host') : t('Make co-host')}</button>` : ''}
                    <button class="danger" data-mod="kick" data-uid="${idAttr}" data-name="${escapeHtml(name)}">${t('Remove from room')}</button>
                    <button class="danger" data-mod="kick-report" data-uid="${idAttr}" data-name="${escapeHtml(name)}">${t('Remove and report')}</button>
                    ${isHost && !p.guest ? `<button class="danger" data-mod="block" data-uid="${idAttr}" data-name="${escapeHtml(name)}">${t('Remove and block')}</button>` : ''}
        `;
        const actionMenu = isSelf ? '' : `
            <div class="mod-menu-wrap">
                <button class="mod-menu-btn" data-mod="menu" data-uid="${idAttr}" title="${menuLabel}" aria-label="${menuLabel}">${Icons.more}</button>
                <div class="mod-menu" id="mod-menu-${idAttr}">
                    ${reportItem}${modItems}
                </div>
            </div>
        `;

        return `
            <div class="participant-item${isHandUp ? ' hand-up' : ''}">
                <div class="participant-avatar">${avatarHtml}</div>
                <div class="participant-info">
                    <strong>${escapeHtml(name)} ${badges}</strong>
                    <small>${t('Joined {time}', { time: formatJoinTime(p.joined_at || p.joinedAt) })}</small>
                </div>
                ${actionMenu}
            </div>
        `;
    }).join('');
}

function formatJoinTime(timestamp) {
    if (!timestamp) return t('recently');
    const date = new Date(timestamp);
    const diffMins = Math.floor((Date.now() - date) / 60000);
    if (diffMins < 1) return t('just now');
    if (diffMins < 60) return tn(diffMins, '1 minute ago', '{n} minutes ago');
    const diffHours = Math.floor(diffMins / 60);
    return tn(diffHours, '1 hour ago', '{n} hours ago');
}

function updateParticipantCount() {
    // the server's list, not the peer connections: a Group call has none, and a guest without devices has no tile
    const count = roomMembers.size + 1;
    document.getElementById('participantCount').textContent = count;
    const label = document.getElementById('participantLabel');
    if (label) label.textContent = tn(count, 'participant', 'participants');
}
