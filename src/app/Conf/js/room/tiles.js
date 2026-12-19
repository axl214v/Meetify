// Room page: video and screen tiles, pin, buttons, camera, microphone, screen share, sidebars.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// One tile per shared screen, next to the sharer's camera tile. A remote screen is spotlighted for us.
function addScreenTile(userId, stream, userName = 'Unknown', { local = false } = {}) {
    const key = `screen-${userId}`;
    document.getElementById(key)?.remove();

    const tile = document.createElement('div');
    tile.id = key;
    tile.className = 'video-container screen-tile';
    tile.dataset.userId = key;

    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.srcObject = stream;

    const overlay = document.createElement('div');
    overlay.className = 'video-overlay';
    const left = document.createElement('div');
    left.className = 'overlay-left';
    const nameEl = document.createElement('span');
    nameEl.className = 'participant-name';
    nameEl.textContent = local ? t('Your screen') : t('{name} · screen', { name: userName });
    left.appendChild(nameEl);
    const right = document.createElement('div');
    right.className = 'overlay-right';
    const pinBtn = document.createElement('button');
    pinBtn.className = 'pin-btn';
    pinBtn.title = t('Pin (spotlight)');
    pinBtn.innerHTML = Icons.pin;
    pinBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePin(key); });
    right.appendChild(pinBtn);
    overlay.appendChild(left);
    overlay.appendChild(right);

    tile.appendChild(video);
    tile.appendChild(overlay);
    document.getElementById(pinnedTiles.size > 0 ? 'filmstrip' : 'videoGrid').appendChild(tile);

    if (!local) pinnedTiles.add(key);
    applyPinLayout();
    updateParticipantCount();
}

function removeScreenTile(userId) {
    const key = `screen-${userId}`;
    const tile = document.getElementById(key);
    if (!tile) return;
    tile.remove();
    pinnedTiles.delete(key);
    applyPinLayout();
    updateParticipantCount();
}

function addRemoteVideo(userId, stream, userName = 'Unknown') {
    let videoContainer = document.getElementById(`video-${userId}`);
    if (videoContainer) videoContainer.remove();

    videoContainer = document.createElement('div');
    videoContainer.id = `video-${userId}`;
    videoContainer.className = 'video-container';
    videoContainer.dataset.userId = String(userId);

    const video = document.createElement('video');
    video.autoplay = true;
    video.playsInline = true;
    video.srcObject = stream;
    Devices.setSpeaker(video, Devices.loadChoice().speakerId);

    const placeholder = document.createElement('div');
    placeholder.className = 'video-placeholder';
    const placeholderAvatar = document.createElement('div');
    placeholderAvatar.className = 'placeholder-avatar';
    placeholderAvatar.textContent = getInitials(userName);
    placeholder.appendChild(placeholderAvatar);

    const overlay = document.createElement('div');
    overlay.className = 'video-overlay';

    const overlayLeft = document.createElement('div');
    overlayLeft.className = 'overlay-left';
    const avatarEl = document.createElement('div');
    avatarEl.className = 'overlay-avatar-initials';
    avatarEl.style.background = stringToColor(userName);
    avatarEl.textContent = getInitials(userName);
    const nameEl = document.createElement('span');
    nameEl.className = 'participant-name';
    nameEl.textContent = userName;
    overlayLeft.appendChild(avatarEl);
    overlayLeft.appendChild(nameEl);
    const handEl = document.createElement('span');
    handEl.className = 'hand-badge';
    handEl.hidden = true;
    handEl.setAttribute('aria-label', t('Hand raised'));
    handEl.innerHTML = Icons.handSmall;
    overlayLeft.appendChild(handEl);

    const overlayRight = document.createElement('div');
    overlayRight.className = 'overlay-right';
    const micPill = document.createElement('div');
    micPill.className = 'status-pill mic-status';
    micPill.innerHTML = Icons.mic;
    const videoPill = document.createElement('div');
    videoPill.className = 'status-pill video-status';
    videoPill.innerHTML = Icons.cam;
    const pinBtn = document.createElement('button');
    pinBtn.className = 'pin-btn';
    pinBtn.title = t('Pin (spotlight)');
    pinBtn.innerHTML = Icons.pin;
    pinBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePin(String(userId));
    });
    overlayRight.appendChild(micPill);
    overlayRight.appendChild(videoPill);
    overlayRight.appendChild(pinBtn);

    overlay.appendChild(overlayLeft);
    overlay.appendChild(overlayRight);

    videoContainer.appendChild(video);
    videoContainer.appendChild(placeholder);
    videoContainer.appendChild(overlay);

    // In spotlight mode new remote participants go to filmstrip
    if (pinnedTiles.size > 0) {
        document.getElementById('filmstrip').appendChild(videoContainer);
        updateFilmstripLabel();
    } else {
        document.getElementById('videoGrid').appendChild(videoContainer);
    }

    if (remoteMediaStates[userId]) {
        const { audio, video: videoEnabled } = remoteMediaStates[userId];
        micPill.innerHTML = audio ? Icons.mic : Icons.micOff;
        videoPill.innerHTML = videoEnabled ? Icons.cam : Icons.camOff;
        videoContainer.classList.toggle('cam-off', !videoEnabled);
    }

    if (pinnedTiles.has(String(userId))) applyPinLayout();
    updateParticipantCount();
    refreshHands();
    Speaking.watch(String(userId), stream, videoContainer);
}

function togglePin(userId) {
    if (pinnedTiles.has(userId)) {
        pinnedTiles.delete(userId);
    } else {
        pinnedTiles.add(userId);
    }
    applyPinLayout();
}

function applyPinLayout() {
    const grid = document.getElementById('videoGrid');
    const filmstrip = document.getElementById('filmstrip');
    const filmstripSection = document.getElementById('filmstripSection');

    const allContainers = [
        ...document.querySelectorAll('#videoGrid .video-container'),
        ...document.querySelectorAll('#filmstrip .video-container')
    ];

    if (pinnedTiles.size === 0) {
        allContainers.forEach(c => grid.appendChild(c));
        filmstripSection.classList.add('hidden');
        // Reset strip-collapsed so it opens fresh next time
        filmstripSection.classList.remove('strip-collapsed');
        const toggleBtn = document.getElementById('filmstripToggleBtn');
        if (toggleBtn) toggleBtn.textContent = t('Hide');
    } else {
        allContainers.forEach(c => {
            const uid = c.dataset.userId;
            if (pinnedTiles.has(uid)) {
                grid.appendChild(c);
            } else {
                filmstrip.appendChild(c);
            }
        });
        filmstripSection.classList.remove('hidden');
        updateFilmstripLabel();
    }

    // Sync pin button appearance
    allContainers.forEach(c => {
        const uid = c.dataset.userId;
        const isPinned = pinnedTiles.has(uid);
        c.classList.toggle('pinned', isPinned);
        const btn = c.querySelector('.pin-btn');
        if (btn) {
            btn.title = isPinned ? t('Unpin') : t('Pin (spotlight)');
            btn.innerHTML = isPinned ? Icons.pinOn : Icons.pin;
        }
    });
}

function updateFilmstripLabel() {
    const count = document.querySelectorAll('#filmstrip .video-container').length;
    const label = document.getElementById('filmstripLabel');
    if (label) label.textContent = tn(count, '{n} other', '{n} others');
}

function toggleStrip() {
    const section = document.getElementById('filmstripSection');
    const btn = document.getElementById('filmstripToggleBtn');
    const collapsed = section.classList.toggle('strip-collapsed');
    btn.textContent = collapsed ? t('Show') : t('Hide');
}

// Invite link points at the join page; it never carries the room password.
async function copyInviteLink() {
    const link = buildInviteLink({ id: conferenceId, invite_code: inviteCode });
    try {
        await navigator.clipboard.writeText(link);
        showNotification(t('Invite link copied'), 'success');
    } catch {
        window.prompt('Copy the invite link:', link);
    }
}

function setupEventListeners() {
    document.getElementById('filmstripToggleBtn').addEventListener('click', toggleStrip);
    document.querySelectorAll('.close-sidebar[data-close]').forEach(btn => btn.addEventListener('click', () => closeSidebar(btn.dataset.close)));
    document.getElementById('toggleMic').addEventListener('click', toggleMicrophone);
    document.getElementById('toggleVideo').addEventListener('click', toggleCamera);
    document.getElementById('toggleScreen').addEventListener('click', toggleScreenShare);
    document.getElementById('toggleParticipants').addEventListener('click', () => toggleSidebar('participants'));
    document.getElementById('toggleChat').addEventListener('click', () => {
        toggleSidebar('chat');
        chat.setVisibility(true);
        updateChatBadge(0);
    });
    document.getElementById('leaveBtn').addEventListener('click', leaveConference);
    document.getElementById('inviteBtn').addEventListener('click', copyInviteLink);

    document.getElementById('localPinBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        togglePin('local');
    });

    setupDevicesMenu();
    setupReactions();
    setupWaitingRoom();
    setupRecording();
    setupPip();
    setupShortcuts();

    const videoMenuBtn = document.getElementById('videoMenuBtn');
    const videoMenu    = document.getElementById('videoMenu');

    videoMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeReactMenu();
        videoMenu.classList.toggle('open');
    });

    // Close dropdown when clicking anywhere else
    document.addEventListener('click', () => videoMenu.classList.remove('open'));

    document.getElementById('flipHBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        flipH = !flipH;
        applyVideoFlip();
    });

    document.getElementById('flipVBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        flipV = !flipV;
        applyVideoFlip();
    });

    document.getElementById('rotateBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        rotated = !rotated;
        applyVideoFlip();
    });
}

function setMicEnabled(enabled, { emit = true } = {}) {
    isAudioEnabled = enabled;
    const audioTrack = localStream?.getAudioTracks()[0];
    if (audioTrack) audioTrack.enabled = isAudioEnabled;

    const btn = document.getElementById('toggleMic');
    const status = document.getElementById('localMicStatus');
    btn?.classList.toggle('muted', !isAudioEnabled);
    if (status) status.innerHTML = isAudioEnabled ? Icons.mic : Icons.micOff;

    if (emit) {
        socket?.emit('media-state-change', { conferenceId, audio: isAudioEnabled, video: isVideoEnabled });
    }
}

function toggleMicrophone() {
    setMicEnabled(!isAudioEnabled);
}

function setCameraEnabled(enabled, { emit = true } = {}) {
    isVideoEnabled = enabled;
    const videoTrack = localStream?.getVideoTracks()[0];
    if (videoTrack) videoTrack.enabled = isVideoEnabled;

    const btn = document.getElementById('toggleVideo');
    const status = document.getElementById('localVideoStatus');
    btn?.classList.toggle('off', !isVideoEnabled);
    document.getElementById('localVideoContainer')?.classList.toggle('cam-off', !isVideoEnabled);
    if (status) status.innerHTML = isVideoEnabled ? Icons.cam : Icons.camOff;

    if (emit) {
        socket?.emit('media-state-change', { conferenceId, audio: isAudioEnabled, video: isVideoEnabled });
    }
}

function toggleCamera() {
    setCameraEnabled(!isVideoEnabled);
}

async function toggleScreenShare() {
    const btn = document.getElementById('toggleScreen');

    if (!isScreenSharing) {
        try {
            screenStream = await navigator.mediaDevices.getDisplayMedia({
                video: { cursor: 'always' },
                audio: false
            });
            const screenTrack = screenStream.getVideoTracks()[0];
            screenTrack.contentHint = 'detail';
            isScreenSharing = true;
            // Announce first so receivers know the next offer / producer is a screen
            socket?.emit('screen-share-start', { conferenceId });

            if (conferenceMode === 'sfu') {
                // SFU: the screen is a second video producer, the camera keeps running
                sfuProducers.screen = await sfuSendTransport.produce({
                    track: screenTrack,
                    appData: { share: true }
                });
            } else {
                // P2P: add the screen as an extra track on every connection and renegotiate
                for (const userId of Object.keys(peers)) {
                    screenSenders[userId] = peers[userId].addTrack(screenTrack, screenStream);
                    await renegotiate(userId);
                }
            }

            addScreenTile('local', screenStream, 'You', { local: true });
            screenTrack.onended = () => stopScreenShare();
            btn.classList.add('sharing');
            btn.innerHTML = Icons.screenStop;

        } catch (error) {
            console.error('Screen share error:', error);
            if (isScreenSharing) await stopScreenShare();
            else showNotification(t('Failed to share screen'), 'error');
        }
    } else {
        await stopScreenShare();
    }
}

async function stopScreenShare() {
    if (screenStream) {
        screenStream.getTracks().forEach(t => t.stop());
        screenStream = null;
    }

    if (conferenceMode === 'sfu') {
        if (sfuProducers.screen) {
            sfuSocket?.emit('sfu:close-producer', { producerId: sfuProducers.screen.id });
            sfuProducers.screen.close();
            delete sfuProducers.screen;
        }
    } else {
        for (const [userId, sender] of Object.entries(screenSenders)) {
            try { peers[userId]?.removeTrack(sender); } catch (_) {}
            delete screenSenders[userId];
            await renegotiate(userId);
        }
    }

    removeScreenTile('local');
    isScreenSharing = false;
    document.getElementById('toggleScreen').classList.remove('sharing');
    document.getElementById('toggleScreen').innerHTML = Icons.screen;
    socket?.emit('screen-share-stop', { conferenceId });
}

function toggleSidebar(type) {
    const participantsSidebar = document.getElementById('participantsSidebar');
    const chatSidebar = document.getElementById('chatSidebar');

    if (type === 'participants') {
        chatSidebar.classList.remove('open');
        participantsSidebar.classList.toggle('open');
    } else {
        participantsSidebar.classList.remove('open');
        chatSidebar.classList.toggle('open');
    }
    refreshHands();
}

function closeSidebar(type) {
    if (type === 'participants') {
        document.getElementById('participantsSidebar').classList.remove('open');
    } else {
        document.getElementById('chatSidebar').classList.remove('open');
    }
}

async function loadParticipants() {
    try {
        const response = guestSession
            ? await fetch(`${API_BASE}/api/guest/participants`, { headers: guestHeaders() })
            : await fetch(`${API_BASE}/api/conferences/${conferenceId}/participants`, { credentials: 'include' });

        if (!response.ok) throw new Error('Failed to load participants');

        const data = await response.json();
        lastParticipants = data.participants || [];
        renderParticipants(lastParticipants);
        updateParticipantCount();

    } catch (error) {
        console.error('Load participants error:', error);
    }
}
