// Room page: chat sending, the call timer, rebuilding the media server connection, leaving for a reason.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();
    if (!message || !socket) return;

    socket.emit('chat-message', {
        conferenceId,
        message,
        timestamp: new Date().toISOString()
    });

    input.value = '';
}

function updateChatBadge(count) {
    const badge = document.getElementById('chatBadge');
    if (count > 0) {
        badge.textContent = count > 99 ? '99+' : count;
        badge.style.display = 'flex';
    } else {
        badge.style.display = 'none';
    }
}

function startRoomTimer() {
    startTime = Date.now();
    roomTimer = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const minutes = Math.floor(elapsed / 60000);
        const seconds = Math.floor((elapsed % 60000) / 1000);
        document.getElementById('roomTimer').textContent =
            `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }, 1000);
}

let sfuRebuilding = false;

function sfuHealthy() {
    const bad = (t) => !t || t.connectionState === 'failed' || t.connectionState === 'closed';
    return !!sfuSocket?.connected && !bad(sfuSendTransport) && !bad(sfuRecvTransport);
}

function watchSfuTransport(transport) {
    transport.on('connectionstatechange', (state) => {
        if (leaving || (transport !== sfuSendTransport && transport !== sfuRecvTransport)) return;
        if (state === 'failed') {
            rebuildSfu();
        } else if (state === 'disconnected') {
            // often heals by itself; if it does not, start over
            later(() => {
                if (transport.connectionState === 'disconnected' &&
                    (transport === sfuSendTransport || transport === sfuRecvTransport)) rebuildSfu();
            }, 10000);
        }
    });
}

/** The Group session is dead (SFU restarted, transport failed, network gone): drop it and start a new one. */
async function rebuildSfu() {
    if (leaving || sfuRebuilding || conferenceMode !== 'sfu') return;
    sfuRebuilding = true;
    resilience.sfuDown = true;
    updateNetBanner();
    try {
        // Everything of the dead session goes; consume() brings the tiles back
        cleanupSfu();
        for (const k of Object.keys(sfuProducers)) delete sfuProducers[k];
        for (const k of Object.keys(sfuConsumers)) delete sfuConsumers[k];
        for (const k of Object.keys(sfuProdInfo)) delete sfuProdInfo[k];
        sfuConsuming.clear();
        for (const id of Object.keys(remoteStreams)) {
            document.getElementById(`video-${id}`)?.remove();
            pinnedTiles.delete(String(id));
            delete remoteStreams[id];
        }
        document.querySelectorAll('.screen-tile').forEach(t => {
            if (t.id !== 'screen-local') { pinnedTiles.delete(t.id); t.remove(); }
        });
        applyPinLayout();
        updateParticipantCount();

        const waits = [0, 2000, 5000, 10000, 20000];
        let ok = false;
        for (const wait of waits) {
            if (leaving) return;
            if (wait) await new Promise(resolve => later(resolve, wait));
            // sfu:get-server-config goes through the signaling socket; when it is back its answer starts us again
            if (!socket?.connected) break;
            try {
                await initSfu();
                ok = sfuHealthy();
            } catch (e) {
                console.warn('[SFU] rebuild attempt failed:', e);
            }
            if (ok) break;
            cleanupSfu();
        }
        if (ok) {
            resilience.sfuDown = false;
            // a screen we were sharing goes out again
            const track = screenStream?.getVideoTracks()[0];
            if (isScreenSharing && track && track.readyState === 'live') {
                socket.emit('screen-share-start', { conferenceId });
                sfuProducers.screen = await sfuSendTransport.produce({ track, appData: { share: true } });
            }
        } else if (socket?.connected) {
            resilience.stuck = true;   // all attempts used: the banner offers a reload
        }
    } finally {
        sfuRebuilding = false;
        updateNetBanner();
    }
}

function cleanupSfu() {
    Object.values(sfuProducers).forEach(p => { try { p?.close(); } catch {} });
    Object.values(sfuConsumers).forEach(c => { try { c?.close(); } catch {} });
    try { sfuSendTransport?.close(); } catch {}
    try { sfuRecvTransport?.close(); } catch {}
    try { sfuSocket?.disconnect(); } catch {}
    sfuSocket = null;
}

// A suspension with no end is stored as the year 9999
function suspendedText({ until, suspensionReason, contact }) {
    const why = suspensionReason || '';
    return new Date(until).getFullYear() >= 9999
        ? t('Your account is suspended. Reason: {reason}. Questions: {contact}', { reason: why, contact })
        : t('Your account is suspended until {date}. Reason: {reason}. Questions: {contact}', { date: new Date(until).toLocaleDateString(), reason: why, contact });
}

function cleanupAndRedirect(reason) {
    // a recording is written before the page goes (at most 5 s)
    const saved = Promise.race([Recorder.stop('leave'), new Promise(r => setTimeout(r, 5000))]);
    teardownResilience();
    if (roomTimer) clearInterval(roomTimer);
    if (localStream) localStream.getTracks().forEach(t => t.stop());
    if (screenStream) screenStream.getTracks().forEach(t => t.stop());
    Object.values(peers).forEach(p => p.close());
    peers = {};
    cleanupSfu();
    stopQualityMonitor();
    if (socket) socket.disconnect();
    alert(reason);
    saved.then(() => { window.location.href = homeUrl(); });
}
