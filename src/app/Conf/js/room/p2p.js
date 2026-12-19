// Room page: peer-to-peer connections, their recovery and renegotiation.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
/**
 * Create a new RTCPeerConnection for a remote participant.
 * @param {string} userId Peer user ID
 * @param {boolean} isInitiator True when this client starts the offer
 * @param {string} userName Display name for UI
 */
async function createPeerConnection(userId, isInitiator, userName = 'Unknown') {
    if (peers[userId]) {
        clearPeerTimers(peers[userId]);
        peers[userId].close();
    }
    delete camStreams[userId];
    delete screenSenders[userId];

    const peerConnection = new RTCPeerConnection(rtcConfig);
    peers[userId] = peerConnection;
    peerConnection._isInitiator = isInitiator;   // only this side sends an ICE-restart offer
    peerConnection._userName = userName;
    peerConnection._restarts = 0;
    // Object.keys(peers) turns ids into strings, the server looks sockets up by the original id type
    peerConnection._userId = userId;

    localStream.getTracks().forEach(track => {
        peerConnection.addTrack(track, localStream);
    });
    // No camera or microphone: keep an empty send slot, so the other side still gets a tile
    // and a device chosen later can be put in with replaceTrack (no renegotiation)
    for (const kind of ['audio', 'video']) {
        if (!localStream.getTracks().some(t => t.kind === kind)) {
            peerConnection.addTransceiver(kind, { direction: 'sendrecv', streams: [localStream] });
        }
    }
    // We join while presenting (we send the offer): the screen goes out next to the camera
    if (isInitiator && isScreenSharing && screenStream) {
        screenSenders[userId] = peerConnection.addTrack(screenStream.getVideoTracks()[0], screenStream);
    }

    // When remote user publishes tracks, attach to a video tile (camera) or a screen tile (second stream)
    peerConnection.ontrack = (event) => {
        const [remoteStream] = event.streams;
        if (!remoteStream) return;
        if (!camStreams[userId]) camStreams[userId] = remoteStream;
        if (remoteStream.id === camStreams[userId].id) {
            addRemoteVideo(userId, remoteStream, userName);
        } else if (event.track.kind === 'video') {
            addScreenTile(userId, remoteStream, userName);
        }
    };

    // Forward local ICE candidates to remote peer via signaling
    peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit('ice-candidate', {
                to: userId,
                candidate: event.candidate
            });
        }
    };

    peerConnection.oniceconnectionstatechange = () => {
        console.log(`ICE state with ${userId}:`, peerConnection.iceConnectionState);
    };

    peerConnection.onicecandidateerror = (e) => {
        console.warn(`ICE candidate error with ${userId}:`, e.errorCode, e.errorText, e.url);
    };

    peerConnection.onconnectionstatechange = () => {
        console.log(`Connection state with ${userId}:`, peerConnection.connectionState);
        onPeerState(userId, peerConnection, peerConnection.connectionState);
    };

    if (isInitiator) {
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);
        socket.emit('offer', { to: userId, offer });
        // An offer that is never answered (the person left without us being told) leaves the connection
        // in "new" for ever: give up after a while, removePeer() tries again a couple of times.
        peerConnection._setupTimer = setTimeout(() => {
            peerConnection._setupTimer = null;
            if (!leaving && peers[userId] === peerConnection && peerConnection.connectionState !== 'connected') {
                removePeer(userId, peerConnection);
            }
        }, PEER_SETUP_MS);
    }

    return peerConnection;
}

// ============================================================
// Peer connection states: a blip heals, a dead connection is restarted, then removed and re-created
// ============================================================
const PEER_GRACE_MS = 8000;      // 'disconnected' often heals by itself
const PEER_SETUP_MS = 20000;     // our first offer: no working connection after this long, remove the peer
const PEER_RESTART_MS = 12000;   // after an ICE restart: give it this long, then remove the peer

const sdpFingerprint = (sdp) => (/a=fingerprint:\S+ (\S+)/.exec(sdp || '') || [])[1] || null;

function later(fn, ms) {
    const t = setTimeout(() => { resilienceTimers.delete(t); fn(); }, ms);
    resilienceTimers.add(t);
    return t;
}

function clearPeerTimers(pc) {
    if (!pc) return;
    clearTimeout(pc._graceTimer);
    clearTimeout(pc._restartTimer);
    clearTimeout(pc._setupTimer);
    pc._graceTimer = pc._restartTimer = pc._setupTimer = null;
}

function setTileReconnecting(userId, on) {
    document.getElementById(`video-${userId}`)?.classList.toggle('reconnecting', on);
}

/** Called for every connectionState change of a peer (and by tests with a made-up state). */
function onPeerState(userId, pc, state) {
    if (leaving || peers[userId] !== pc) return;

    if (state === 'connected') {
        clearPeerTimers(pc);
        pc._restarts = 0;
        pc._restartPending = false;
        delete recreateTries[userId];
        setTileReconnecting(userId, false);
        return;
    }
    if (state === 'disconnected') {
        // keep the tile, show "Reconnecting…", wait: it often comes back
        setTileReconnecting(userId, true);
        if (!pc._graceTimer && !pc._restartTimer) {
            pc._graceTimer = setTimeout(() => {
                pc._graceTimer = null;
                if (peers[userId] === pc && pc.connectionState !== 'connected') recoverPeer(userId, pc);
            }, PEER_GRACE_MS);
        }
        return;
    }
    if (state === 'failed') {
        clearTimeout(pc._graceTimer);
        pc._graceTimer = null;
        recoverPeer(userId, pc);
    }
}

/** First trouble: ICE restart. Second trouble: remove the peer (and try a fresh connection later). */
function recoverPeer(userId, pc) {
    if (pc._restarts >= 1) { removePeer(userId, pc); return; }
    pc._restarts++;
    setTileReconnecting(userId, true);
    restartPeerIce(userId);
    clearTimeout(pc._restartTimer);
    pc._restartTimer = setTimeout(() => {
        pc._restartTimer = null;
        if (peers[userId] === pc && pc.connectionState !== 'connected') removePeer(userId, pc);
    }, PEER_RESTART_MS);
}

/** Only the side that made the first offer sends the restart offer; the other answers it. */
function restartPeerIce(userId) {
    const pc = peers[userId];
    if (!pc || !pc._isInitiator) return;
    if (!socket?.connected) { pc._restartPending = true; return; }   // offers cannot get through now
    pc._restartPending = false;
    try { pc.restartIce(); } catch (e) { console.warn('restartIce failed:', e); }
    renegotiate(userId);
}

function removePeer(userId, pc) {
    clearPeerTimers(pc);
    if (peers[userId] === pc) delete peers[userId];
    try { pc.close(); } catch { /* already closed */ }
    delete camStreams[userId];
    delete screenSenders[userId];
    document.getElementById(`video-${userId}`)?.remove();
    pinnedTiles.delete(String(userId));
    removeScreenTile(userId);
    applyPinLayout();
    updateParticipantCount();
    scheduleRecreate(userId, pc._userName);
}

/** The person is still in the room (nobody told us they left): try a fresh connection, a couple of times. */
function scheduleRecreate(userId, userName) {
    if (leaving || (recreateTries[userId] || 0) >= 2) return;
    recreateTries[userId] = (recreateTries[userId] || 0) + 1;
    // both sides lost each other: the lower id goes first, the other waits (no offer collision)
    const delay = idPrecedes(currentUser.id, userId) ? 1500 : 4500;
    later(async () => {
        if (leaving || peers[userId] || !socket?.connected || (recreateTries[userId] || 0) >= 99) return;
        try { await createPeerConnection(userId, true, userName); }
        catch (e) { console.warn('re-create failed:', e); }
    }, delay);
}

// Signaling for one peer runs one step at a time: an answer must be applied before the next offer
const signalQueues = {};
function enqueueSignal(userId, fn) {
    const run = (signalQueues[userId] || Promise.resolve()).then(fn).catch(e => console.warn('signaling failed:', e));
    signalQueues[userId] = run;
    return run;
}

// New offer on a live connection after a local track was added or removed
function renegotiate(userId) {
    return enqueueSignal(userId, () => renegotiateNow(userId));
}

async function renegotiateNow(userId) {
    const pc = peers[userId];
    if (!pc) return;
    try {
        pc._makingOffer = true;
        const offer = await pc.createOffer();
        if (pc.signalingState !== 'stable') return;
        await pc.setLocalDescription(offer);
        socket.emit('offer', { to: pc._userId, offer: pc.localDescription });
    } catch (e) {
        console.warn('renegotiate failed:', e);
    } finally {
        pc._makingOffer = false;
    }
}
