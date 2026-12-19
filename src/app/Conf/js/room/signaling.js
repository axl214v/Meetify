// Room page: joining and the socket events.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
/**
 * Initialize Socket.IO connection and configure signaling events.
 * - fetch token from API for authenticated signaling
 * - join conference after connect
 * - handle participants, offers/answers, ICE candidates, and messages
 */
function sendJoin() {
    socket.emit('join-conference', {
        conferenceId,
        userId: currentUser.id,
        userName: currentUser.username || currentUser.email
    });
}

async function initSocket() {
    let token = null;
    if (guestSession) {
        token = guestSession.token;
    } else {
        const tokenRes = await fetch(`${API_BASE}/api/auth/token`, {
            credentials: 'include'
        });
        const tokenData = await tokenRes.json();
        token = tokenData.token || null;
    }

    // The token is asked for again on every (re)connect: a user token can run out during a long call
    socket = io(SOCKET_URL, {
        transports: ['websocket', 'polling'],
        auth: async (cb) => {
            if (guestSession) return cb({ token: guestSession.token });
            try {
                const r = await fetch(`${API_BASE}/api/auth/token`, { credentials: 'include' });
                const d = await r.json();
                if (d.token) token = d.token;
            } catch { /* keep the last one */ }
            cb({ token });
        }
    });
    startNetworkWatch();

    socket.on('connect', () => {
        console.log('Connected to signaling server');
        resilience.serverDown = false;
        updateNetBanner();
        joinedConference = true;
        sendJoin();
    });

    // Existing participants. The first answer starts the call; after a reconnect the same answer
    // is a resync (see applyRoomParticipants). Answers are applied one at a time, newest last.
    socket.on('room-participants', async (payload) => {
        if (leaving) return;
        document.body.classList.remove('busy');
        if (resyncing) { resyncQueued = payload; return; }
        resyncing = true;
        try {
            let next = payload;
            while (next && !leaving) {
                resyncQueued = null;
                await applyRoomParticipants(next);
                next = resyncQueued;
            }
        } catch (e) {
            console.error('room-participants failed:', e);
        } finally {
            resyncing = false;
        }
    });
    // New user joined — existing user is NOT initiator, waits for offer
    socket.on('user-connected', ({ userId, userName }) => {
        delete recreateTries[userId];
        // The newcomer sends the offer; the peer connection is created once, when it arrives.
        // (Creating it here too made the offer handler close it and open a second one with a new TURN relay.)
        console.log('User connected:', userId, userName);
        roomMembers.add(String(userId));
        updateParticipantCount();
        loadParticipants();
        // We made an offer while this person's connection was down (the server kept their place), so it
        // never arrived. They are back: send it again. Their own offer loses the collision as usual.
        const pc = peers[userId];
        if (pc && pc._isInitiator && pc.signalingState === 'have-local-offer' && !pc.remoteDescription && pc.localDescription) {
            socket.emit('offer', { to: userId, offer: pc.localDescription });
        }   // guests are not in the database: the list comes from the live room
    });

    // Peer left the conference, clean up local RTCPeerConnection and UI
    socket.on('user-disconnected', ({ userId }) => {
        console.log('User disconnected:', userId);
        recreateTries[userId] = 99;   // they left: a failed connection must not be re-created
        if (recordingUsers.delete(String(userId))) renderRecording();
        if (peers[userId]) {
            clearPeerTimers(peers[userId]);
            peers[userId].close();
            delete peers[userId];
        }
        delete camStreams[userId];
        delete screenSenders[userId];
        roomScreenShareState.delete(userId);
        roomMembers.delete(String(userId));
        // the server forgets the hand of someone who left and sends no user-hand for it
        if (raisedHands.delete(String(userId))) refreshHands();
        const videoContainer = document.getElementById(`video-${userId}`);
        if (videoContainer) videoContainer.remove();
        pinnedTiles.delete(String(userId));
        removeScreenTile(userId);
        applyPinLayout();
        updateParticipantCount();
        loadParticipants();
    });

    socket.on('user-screen-share-start', ({ userId, userName }) => {
        roomScreenShareState.add(userId);
        showNotification(t('{name} started screen sharing', { name: userName }), 'info');

        const container = document.getElementById(`video-${userId}`);
        if (container) container.classList.add('screen-sharing');
    });

    socket.on('user-screen-share-stop', ({ userId }) => {
        roomScreenShareState.delete(userId);

        const container = document.getElementById(`video-${userId}`);
        if (container) container.classList.remove('screen-sharing');
        removeScreenTile(userId);
    });

    socket.on('offer', ({ userId, offer, userName }) => enqueueSignal(userId, async () => {
        console.log('Received offer from:', userId);
        const existing = peers[userId];
        let isRenegotiation = existing && (existing.remoteDescription || existing.signalingState === 'have-local-offer');
        if (isRenegotiation && existing.remoteDescription) {
            // An offer with another DTLS fingerprint comes from a connection the other side has rebuilt
            // (after a long outage): it is a new connection, not a renegotiation of this one.
            const before = sdpFingerprint(existing.remoteDescription.sdp);
            const now = sdpFingerprint(offer?.sdp);
            if (before && now && before !== now) isRenegotiation = false;
        }
        if (isRenegotiation) {
            // A screen track was added or removed. On a collision the peer with the higher id is
            // polite: it drops its own offer and answers, the other one ignores the offer.
            const collision = existing._makingOffer || existing.signalingState !== 'stable';
            if (collision && idPrecedes(currentUser.id, userId)) return;
        } else {
            await createPeerConnection(userId, false, userName);
        }
        await peers[userId].setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingCandidates(userId);
        const answer = await peers[userId].createAnswer();
        await peers[userId].setLocalDescription(answer);
        socket.emit('answer', { to: userId, answer });

        // A newcomer's offer only matches our camera and mic, so a screen we are already sharing
        // goes out in a second round
        if (!isRenegotiation && isScreenSharing && screenStream) {
            screenSenders[userId] = peers[userId].addTrack(screenStream.getVideoTracks()[0], screenStream);
            await renegotiateNow(userId);
        }
    }));

    socket.on('answer', ({ userId, answer }) => enqueueSignal(userId, async () => {
        console.log('Received answer from:', userId);
        const pc = peers[userId];
        if (pc && pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
            await flushPendingCandidates(userId);
        }
    }));

    socket.on('ice-candidate', async ({ userId, candidate }) => {
        if (!candidate) return;
        const pc = peers[userId];
        if (pc && pc.remoteDescription) {
            try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); }
            catch (e) { console.warn('addIceCandidate failed:', e); }
        } else {
            (pendingCandidates[userId] = pendingCandidates[userId] || []).push(candidate);
        }
    });

    socket.on('chat-message', ({ userId, userName, message, timestamp }) => {
        const isOwn = userId === currentUser.id;
        chat.addMessage({ message, userName, timestamp }, isOwn);
        if (!document.getElementById('chatSidebar').classList.contains('open')) {
            updateChatBadge(chat.getUnreadCount());
        }
    });

    // Raised hands and reactions (nothing is stored; the server just relays them to the room)
    socket.on('user-hand', ({ userId, raised }) => {
        const key = String(userId);
        const had = raisedHands.has(key);
        if (raised) raisedHands.add(key); else raisedHands.delete(key);
        if (raised && !had && !isMe(userId)) {
            const name = document.getElementById(`video-${userId}`)?.querySelector('.participant-name')?.textContent || 'Someone';
            showNotification(t('{name} raised a hand', { name }), 'info', 3000);
        }
        refreshHands();
    });
    socket.on('user-reaction', ({ userId, reaction }) => showReaction(userId, reaction));

    // Keep remote media mute/camera status in sync across participants
    socket.on('user-media-state', ({ userId, audio, video }) => {
        updateRemoteMediaState(userId, audio, video);
    });

    // Handle signaling socket disconnect (network, server down etc.)
    socket.on('disconnect', (reason) => {
        console.log('Disconnected from signaling server:', reason);
        // Media between browsers keeps flowing; Socket.IO reconnects and the room answer resyncs us
        if (leaving || reason === 'io client disconnect') return;
        resilience.serverDown = true;
        updateNetBanner();
    });

    socket.on('connect_error', (err) => {
        console.warn('Signaling connect error:', err?.message);
        if (leaving) return;
        resilience.serverDown = true;
        updateNetBanner();
    });

    socket.on('error', (err) => {
        console.error('Socket error:', err);
    });

    // Forced media change by host/co-host
    socket.on('force-muted', ({ audio, video, screen }) => {
        if (audio === false) setMicEnabled(false);
        if (video === false) setCameraEnabled(false);
        if (screen === false && isScreenSharing) stopScreenShare();
        showNotification(t('Your media was muted by the host'), 'warning');
    });

    // Chat ban/unban by host/co-host
    socket.on('chat-banned', ({ banned }) => {
        chat.setEnabled(!banned);
        showNotification(
            banned ? t('You have been banned from chat') : t('Your chat access has been restored'),
            banned ? 'warning' : 'info'
        );
    });

    // Kicked from conference
    socket.on('force-disconnect', ({ message }) => {
        cleanupAndRedirect(message ? t(message) : t('You have been removed from the conference.'));
    });

    // Rejected on re-join after kick, or P2P room full
    socket.on('join-rejected', (data = {}) => {
        const { reason } = data;
        // Not an ending: the room is fine, the server has no room for more Group calls right now
        if (reason === 'busy') {
            hideWaitRoom();
            document.getElementById('busyCreate').hidden = !!guestSession;
            document.body.classList.add('busy');
            return;
        }
        const msg = reason === 'suspended'
            ? suspendedText(data)
            : reason === 'unavailable' || reason === 'closed'
            ? t('This room is not available.')
            : reason === 'full'
            ? t('This room is full.')
            : reason === 'locked'
            ? t('This room is locked. Ask the host to unlock it.')
            : reason === 'denied'
            ? t('The host did not let you in.')
            : reason === 'forbidden'
                ? t('Join this conference first (password or invite required).')
                : t('You have been kicked from this conference.');
        cleanupAndRedirect(msg);
    });

    // Waiting room: the server holds us outside until a moderator admits us
    socket.on('join-pending', ({ moderatorPresent } = {}) => showWaitRoom(moderatorPresent !== false));
    socket.on('join-admitted', () => { hideWaitRoom(); sendJoin(); });
    socket.on('waiting-list', ({ waiting } = {}) => setWaiting(waiting));
    socket.on('waiting-update', ({ waiting } = {}) => setWaiting(waiting, true));
    socket.on('room-lock', ({ locked } = {}) => setLocked(locked));
    socket.on('room-settings', ({ waitingRoom, allowRecording: rec } = {}) => {
        if (waitingRoom !== undefined) {
            waitingRoomOn = !!waitingRoom;
            if (!waitingRoomOn) setWaiting([]);
            updateModControls();
        }
        if (rec !== undefined) { allowRecording = !!rec; renderRecording(); }
    });
    socket.on('user-recording', ({ userId, userName, recording } = {}) => onUserRecording(userId, userName, recording));
    socket.on('recording-stop-forced', () => {
        if (!Recorder.isRecording()) return;
        Recorder.stop('forced');
        showNotification(t('Your recording was stopped by the host.'), 'warning');
    });

    // Another participant was kicked — update UI
    socket.on('user-kicked', ({ userId: kickedUserId, kickerName }) => {
        const el = document.getElementById(`video-${kickedUserId}`);
        if (el) el.remove();
        removeScreenTile(kickedUserId);
        pinnedTiles.delete(String(kickedUserId));
        roomMembers.delete(String(kickedUserId));
        if (recordingUsers.delete(String(kickedUserId))) renderRecording();
        if (raisedHands.delete(String(kickedUserId))) refreshHands();
        applyPinLayout();
        updateParticipantCount();
        showNotification(t('A participant was removed by {name}', { name: kickerName }), 'info');
        loadParticipants();
    });

    // Co-host role update
    socket.on('user-role-change', ({ userId: changedId, isCoHost }) => {
        if (isCoHost) coHosts.add(changedId);
        else coHosts.delete(changedId);
        if (String(changedId) === String(currentUser?.id)) { if (!isModerator()) setWaiting([]); updateModControls(); renderRecording(); }
        loadParticipants();
    });

    // Chat ban badge update for the room
    socket.on('user-chat-banned', ({ userId: bannedId, banned }) => {
        if (banned) chatBanned.add(bannedId);
        else chatBanned.delete(bannedId);
        loadParticipants();
    });
}

/**
 * The room's answer to our join. The first one starts the call. After a reconnect (network blip,
 * backend restart) it is a resync: connections that are still healthy are kept, only missing ones are
 * created, and the Group session is rebuilt only when it is really dead.
 */
async function applyRoomParticipants({ participants, roomState, iceServers, resumed }) {
    if (iceServers && iceServers.length > 0) rtcConfig = { iceServers };
    console.log('room-participants received:', JSON.stringify(participants), 'roomState:', roomState);

    hideWaitRoom();
    if (roomState?.coHosts) coHosts = new Set(roomState.coHosts);
    if (roomState) {            // after the roles: the controls and the record item depend on them
        waitingRoomOn = !!roomState.waitingRoom;
        allowRecording = !!roomState.allowRecording;
        setLocked(roomState.locked);
        setRecordingFromState(roomState.recording);
    }
    if (roomState?.chatBanned) chatBanned = new Set(roomState.chatBanned);
    if (roomState?.raisedHands) {
        raisedHands.clear();
        roomState.raisedHands.forEach(id => raisedHands.add(String(id)));
        refreshHands();
    }

    roomMembers.clear();
    participants.forEach(p => { if (!isMe(p.userId)) roomMembers.add(String(p.userId)); });

    // A re-join after the others were told we left (an outage longer than the server's grace period):
    // they closed their side, so a connection that is not working right now is dead, not recovering.
    const droppedByOthers = mediaReady && resumed === false;

    KeepAwake.start();   // the call has started: the screen stays on (asked again after a hidden tab)

    // Only the first time: after a reconnect the person's current mute state stays
    if (!mediaReady) {
        let joinAudio = lobbyChoice.audio;
        const joinVideo = lobbyChoice.video;
        if (participants.length > 5 && joinAudio) {
            joinAudio = false;
            showNotification(t('Large room detected — microphone muted on join'), 'info');
        }
        await initLocalMedia({ audio: joinAudio, video: joinVideo });
        mediaReady = true;
    }
    // Tell the others the real state (the server forgot it if we were dropped, and assumes "on" for a newcomer)
    socket.emit('media-state-change', { conferenceId, audio: isAudioEnabled, video: isVideoEnabled });
    // same for the screen: the server may hold the flag of an older window, or have lost ours
    socket.emit(isScreenSharing ? 'screen-share-start' : 'screen-share-stop', { conferenceId });

    if (conferenceMode === 'sfu') {
        if (!sfuRebuilding) {
            if (!sfuSendTransport) {
                try { await initSfu(); }
                catch (e) { console.error('[SFU] first start failed:', e); cleanupSfu(); rebuildSfu(); }
            } else if (!sfuHealthy()) {
                rebuildSfu();
            }
        }
    } else {
        for (const p of participants) {
            if (p.userId === currentUser.id) continue;
            const pc = peers[p.userId];
            const alive = pc && pc.signalingState !== 'closed' && pc.connectionState !== 'failed' && pc.connectionState !== 'closed'
                && !(droppedByOthers && pc.connectionState !== 'connected');
            if (!alive) {
                await createPeerConnection(p.userId, true, p.userName);
            } else if (pc._isInitiator && pc.signalingState === 'have-local-offer' && pc.localDescription) {
                // our offer may have been lost while we were away: send it again
                socket.emit('offer', { to: p.userId, offer: pc.localDescription });
            }
            if (p.mediaState) {
                updateRemoteMediaState(p.userId, p.mediaState.audio, p.mediaState.video);
            }
        }
        // restarts that could not be sent while the signaling connection was down
        for (const id of Object.keys(peers)) {
            if (peers[id]._restartPending) restartPeerIce(id);
        }
    }
    loadParticipants();
    startQualityMonitor();
}
