// Room page: page load, room details, local media and the lobby.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// Initialize application when DOM is loaded
// - validate conference ID from query
// - load user and conference data
// - initialize camera/microphone and socket
// - set up UI event handlers and timer
document.addEventListener('DOMContentLoaded', async () => {
    const urlParams = new URLSearchParams(window.location.search);
    conferenceId = urlParams.get('id');

    if (!conferenceId) {
        showNotification(t('No conference ID provided'), 'error');
        window.location.href = 'conf.html';
        return;
    }

    try {
        const meRes = await fetch(`${API_BASE}/api/auth/me`, { credentials: 'include' });
        if (meRes.ok) {
            currentUser = (await meRes.json()).user;
        } else {
            // Not signed in: a guest token for this room is the only other way in
            guestSession = readGuestSession();
            if (!guestSession) { window.location.href = '/auth/Auth.html'; return; }
            const gRes = await fetch(`${API_BASE}/api/guest/session`, { headers: guestHeaders() });
            if (!gRes.ok) {
                const err = await gRes.json().catch(() => ({}));
                clearGuestSession();
                showNotification(err.message ? t(err.message) : t('Your guest session has expired.'), 'error');
                setTimeout(() => { window.location.href = '/'; }, 1500);
                return;
            }
            const gData = await gRes.json();
            guestConference = gData.conference;
            // the server adds the same "(guest)" mark to the name everyone else sees
            currentUser = { ...gData.user, username: `${gData.user.username} (guest)` };
        }

        chat = new Chat('chatMessages', 'chatInput', 'sendBtn');
        chat.setCurrentUser({
            userId: currentUser.id,
            userName: currentUser.username || currentUser.email
        });
        chat.onSend((messageData) => {
            socket?.emit('chat-message', {
                conferenceId,
                message: messageData.message,
                timestamp: messageData.timestamp
            });
        });

        await loadConferenceDetails();
        if (redirecting) return;
        // Lobby: pick devices and see yourself; nothing connects until "Join now"
        await runLobby();
        // Socket first — чтобы получить roomState до инициализации медиа
        await initSocket();
        setupEventListeners();
        startRoomTimer();

    } catch (error) {
        console.error('Initialization error:', error);
        showNotification(t('Failed to join conference. Check camera/microphone permissions.'), 'error');
        window.location.href = 'conf.html';
    }
});

async function loadConferenceDetails() {
    if (guestSession) {
        const c = guestConference;
        isHost         = false;
        hostId         = c.host_id || null;
        conferenceMode = c.mode || 'p2p';
        inviteCode     = c.invite_code || null;
        document.getElementById('modeBadge').textContent = conferenceMode === 'sfu' ? t('Group') : 'P2P';
        document.getElementById('roomId').textContent = `#${c.id}`;
        document.getElementById('conferenceName').textContent = c.name;
        await loadParticipants();
        return;
    }
    try {
        await rejoinAfterReload();
        const response = await fetch(`${API_BASE}/api/conferences/${conferenceId}`, {
            credentials: 'include'
        });

        if (response.status === 403) {
            const err = await response.json();
            showNotification(
                err.requiresPassword
                    ? t('Password required — opening the join page.')
                    : t('Access denied.'),
                'error'
            );
            redirecting = true;
            setTimeout(() => window.location.href = err.requiresPassword
                ? `conf_join.html?id=${encodeURIComponent(conferenceId)}` : 'conf.html', 1200);
            return;
        }

        if (!response.ok) throw new Error('Conference not found');

        const data = await response.json();

        isHost         = data.conference.isHost || false;
        hostId         = data.conference.host_id || null;
        conferenceMode = data.conference.mode || 'p2p';
        inviteCode     = data.conference.invite_code || null;
        waitingRoomOn  = !!data.conference.waiting_room;
        allowRecording = !!data.conference.allow_recording;
        document.getElementById('modeBadge').textContent = conferenceMode === 'sfu' ? t('Group') : 'P2P';
        document.getElementById('roomId').textContent = `#${data.conference.id}`;

        // Прямой заход по URL без участия — редирект
        if (!data.conference.isParticipant && !data.conference.isHost) {
            showNotification(t('Join this conference first.'), 'info');
            redirecting = true;
            setTimeout(() => window.location.href = `conf_join.html?id=${encodeURIComponent(conferenceId)}`, 800);
            return;
        }

        document.getElementById('conferenceName').textContent = data.conference.name;
        await loadParticipants();

    } catch (error) {
        console.error('Load conference error:', error);
        throw error;
    }
}

function updateRemoteMediaState(userId, audio, video) {
    remoteMediaStates[userId] = { audio, video };

    document.getElementById(`video-${userId}`)?.classList.toggle('cam-off', !video);
    // getElementById, not a "#video-<id>" selector: guest ids contain a colon
    const tile = document.getElementById(`video-${userId}`);
    const micStatus = tile?.querySelector('.mic-status');
    const videoStatus = tile?.querySelector('.video-status');
    if (micStatus) micStatus.innerHTML = audio ? Icons.mic : Icons.micOff;
    if (videoStatus) videoStatus.innerHTML = video ? Icons.cam : Icons.camOff;
}

/**
 * Apply the stream chosen in the lobby to the room. No new permission prompt: the lobby already
 * holds the stream. Without any device the room still works for listening and chat (empty stream).
 * @param {{ audio: boolean, video: boolean }} options  wanted start state (mic / camera on)
 */
async function initLocalMedia({ audio = true, video = true } = {}) {
    if (!localStream) localStream = new MediaStream();

    // Sync state flags with the tracks that really exist
    isAudioEnabled = audio && localStream.getAudioTracks().length > 0;
    isVideoEnabled = video && localStream.getVideoTracks().length > 0;
    localStream.getAudioTracks().forEach(t => { t.enabled = isAudioEnabled; });
    localStream.getVideoTracks().forEach(t => { t.enabled = isVideoEnabled; });

    document.getElementById('localVideo').srcObject = localStream;
    updateMediaControlsUI();
    Speaking.watch('local', localStream, document.getElementById('localVideoContainer'));
    console.log('Local media initialized', { audio: isAudioEnabled, video: isVideoEnabled });
}

// ============================================================
// Lobby: check devices before joining
// ============================================================

/** Resolves when the person presses "Join now". Leaves the lobby stream in `localStream`. */
function runLobby() {
    const $ = (id) => document.getElementById(id);
    const saved = Devices.loadChoice();
    let micOn = !saved.micOff;
    let camOn = !saved.camOff;
    let stream = null;
    let meter = { stop() {}, resume() {} };
    let run = 0;   // a newer start() makes an older one drop its stream

    $('lobbyTitle').textContent = $('conferenceName').textContent || t('Ready to join?');
    $('lobbyBack').href = homeUrl();
    if (Devices.speakerSupported) $('lobbySpeakerField').hidden = false;

    const stopStream = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
    const leavePage = () => { meter.stop(); stopStream(); };
    window.addEventListener('pagehide', leavePage);

    const reflect = () => {
        const hasMic = !!stream && stream.getAudioTracks().length > 0;
        const hasCam = !!stream && stream.getVideoTracks().length > 0;
        stream?.getAudioTracks().forEach(t => { t.enabled = micOn; });
        stream?.getVideoTracks().forEach(t => { t.enabled = camOn; });
        const micBtn = $('lobbyMicBtn'), camBtn = $('lobbyCamBtn');
        micBtn.classList.toggle('off', !micOn || !hasMic);
        camBtn.classList.toggle('off', !camOn || !hasCam);
        micBtn.innerHTML = micOn && hasMic ? Icons.mic : Icons.micOff;
        camBtn.innerHTML = camOn && hasCam ? Icons.cam : Icons.camOff;
        micBtn.disabled = !hasMic;
        camBtn.disabled = !hasCam;
        $('lobbyPreview').classList.toggle('cam-off', !camOn || !hasCam);
        $('lobbyNoCam').textContent = hasCam ? t('Camera is off') : t('No camera');
    };

    const fillLists = async () => {
        const list = await Devices.listDevices();
        const choice = Devices.loadChoice();
        Devices.fillSelect($('lobbyMic'), list.mics, Devices.trackDeviceId(stream, 'audio') || choice.micId);
        Devices.fillSelect($('lobbyCam'), list.cams, Devices.trackDeviceId(stream, 'video') || choice.camId);
        if (Devices.speakerSupported) Devices.fillSelect($('lobbySpeaker'), list.speakers, choice.speakerId);
    };

    const start = async ({ camId, micId }) => {
        const mine = ++run;
        meter.stop();
        stopStream();
        const { stream: s, error } = await Devices.getStream({ camId: camId || null, micId: micId || null });
        if (mine !== run) { s?.getTracks().forEach(t => t.stop()); return; }
        stream = s;
        $('lobbyError').textContent = Devices.errorText(error);
        $('lobbyVideo').srcObject = stream;
        meter = Devices.createLevelMeter(stream, $('lobbyMeter'));
        reflect();
        await fillLists();
        reflect();
    };

    // browsers start the level meter suspended until the page was clicked
    $('lobby').addEventListener('click', () => meter.resume());
    $('lobbyMicBtn').addEventListener('click', () => { micOn = !micOn; reflect(); });
    $('lobbyCamBtn').addEventListener('click', () => { camOn = !camOn; reflect(); });
    const restartWithSelection = () => start({ camId: $('lobbyCam').value, micId: $('lobbyMic').value });
    $('lobbyMic').addEventListener('change', restartWithSelection);
    $('lobbyCam').addEventListener('change', restartWithSelection);
    $('lobbySpeaker').addEventListener('change', () => Devices.saveChoice({ speakerId: $('lobbySpeaker').value }));
    // a headset plugged in while the lobby is open
    Devices.onChange(() => { if (document.body.classList.contains('in-lobby')) fillLists(); });

    return new Promise((resolve) => {
        $('lobbyJoin').addEventListener('click', () => {
            $('lobbyJoin').disabled = true;
            meter.stop();
            window.removeEventListener('pagehide', leavePage);
            Devices.saveChoice({
                camId: $('lobbyCam').value || null,
                micId: $('lobbyMic').value || null,
                speakerId: Devices.speakerSupported ? ($('lobbySpeaker').value || null) : null,
                micOff: !micOn,
                camOff: !camOn
            });
            lobbyChoice = { audio: micOn, video: camOn };
            localStream = stream || new MediaStream();
            stream = null;   // the room owns the tracks now
            $('lobbyVideo').srcObject = null;
            document.body.classList.remove('in-lobby');
            resolve();
        });

        // The first preview; the Join button is usable once the devices have been asked
        start({ camId: saved.camId, micId: saved.micId }).finally(() => { $('lobbyJoin').disabled = false; });
    });
}
