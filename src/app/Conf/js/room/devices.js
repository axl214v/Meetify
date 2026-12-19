// Room page: the devices menu and the media control buttons.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// ============================================================
// Devices menu in the room (switch while the call is running)
// ============================================================

async function refreshDeviceMenu() {
    const $ = (id) => document.getElementById(id);
    const list = await Devices.listDevices();
    const choice = Devices.loadChoice();
    Devices.fillSelect($('devMic'), list.mics, Devices.trackDeviceId(localStream, 'audio') || choice.micId);
    Devices.fillSelect($('devCam'), list.cams, Devices.trackDeviceId(localStream, 'video') || choice.camId);
    if (Devices.speakerSupported) {
        $('devSpeakerLabel').hidden = false;
        $('devSpeaker').hidden = false;
        Devices.fillSelect($('devSpeaker'), list.speakers, choice.speakerId);
    }
    $('devSwitchCam').hidden = list.cams.length < 2;   // phones: front and back; never on a laptop with one camera
}

/** The sender of a peer connection that carries our camera / microphone (never the screen share). */
function mediaSender(pc, kind, userId) {
    const t = pc.getTransceivers().find(tr =>
        tr.currentDirection !== 'stopped' && tr.receiver?.track?.kind === kind && tr.sender !== screenSenders[userId]);
    return t ? t.sender : null;
}

/** Switch the microphone or camera to another device without renegotiation. */
async function switchDevice(kind, deviceId) {
    if (!deviceId || !localStream) return;
    let track;
    try {
        track = await Devices.getTrack(kind, deviceId);
    } catch (err) {
        showNotification(Devices.errorText(err) || t('Could not switch the device.'), 'error');
        refreshDeviceMenu();
        return;
    }

    const old = (kind === 'audio' ? localStream.getAudioTracks() : localStream.getVideoTracks())[0];
    const wasEnabled = kind === 'audio' ? isAudioEnabled : isVideoEnabled;
    track.enabled = old ? wasEnabled : true;
    if (old) { localStream.removeTrack(old); old.stop(); }
    localStream.addTrack(track);

    if (conferenceMode === 'sfu') {
        const key = kind === 'audio' ? 'audio' : 'video';
        try {
            if (sfuProducers[key]) await sfuProducers[key].replaceTrack({ track });
            else if (sfuSendTransport) sfuProducers[key] = await sfuSendTransport.produce({ track });
        } catch (err) { console.warn('[Devices] SFU replaceTrack failed:', err); }
    } else {
        for (const [userId, pc] of Object.entries(peers)) {
            try { await mediaSender(pc, kind, userId)?.replaceTrack(track); }
            catch (err) { console.warn('[Devices] replaceTrack failed for', userId, err); }
        }
    }

    document.getElementById('localVideo').srcObject = localStream;
    // first device of its kind: it starts switched on
    if (!old) { if (kind === 'audio') setMicEnabled(true); else setCameraEnabled(true); }
    updateMediaControlsUI();
    Devices.saveChoice(kind === 'audio' ? { micId: deviceId } : { camId: deviceId });
}

let speakerWarned = false;
async function applySpeaker(id) {
    if (!Devices.speakerSupported || !id) return;
    const videos = document.querySelectorAll('#videoGrid video, #filmstrip video');
    let failed = false;
    for (const v of videos) {
        if (v.id === 'localVideo') continue;
        if (!(await Devices.setSpeaker(v, id))) failed = true;
    }
    if (failed && !speakerWarned) {
        speakerWarned = true;
        showNotification(t('Could not switch the speakers. The system default is used.'), 'error');
    }
}

function setupDevicesMenu() {
    const $ = (id) => document.getElementById(id);
    // One tap from the front to the back camera (and round again)
    $('devSwitchCam').addEventListener('click', async (e) => {
        e.stopPropagation();
        const list = await Devices.listDevices();
        if (list.cams.length < 2) return;
        const current = Devices.trackDeviceId(localStream, 'video');
        const i = list.cams.findIndex(c => c.id === current);
        const next = list.cams[(i + 1) % list.cams.length];
        await switchDevice('video', next.id);
        refreshDeviceMenu();
    });
    // clicks inside the block must not close the menu
    $('devBlock').addEventListener('click', (e) => e.stopPropagation());
    $('devMic').addEventListener('change', () => switchDevice('audio', $('devMic').value));
    $('devCam').addEventListener('change', () => switchDevice('video', $('devCam').value));
    $('devSpeaker').addEventListener('change', () => {
        Devices.saveChoice({ speakerId: $('devSpeaker').value });
        applySpeaker($('devSpeaker').value);
    });
    Devices.onChange(refreshDeviceMenu);
    refreshDeviceMenu().then(() => applySpeaker(Devices.loadChoice().speakerId));
}

function updateMediaControlsUI() {
    const micBtn = document.getElementById('toggleMic');
    const videoBtn = document.getElementById('toggleVideo');
    const micStatus = document.getElementById('localMicStatus');
    const videoStatus = document.getElementById('localVideoStatus');

    micBtn?.classList.toggle('muted', !isAudioEnabled);
    videoBtn?.classList.toggle('off', !isVideoEnabled);
    document.getElementById('localVideoContainer')?.classList.toggle('cam-off', !isVideoEnabled);
    if (micStatus) micStatus.innerHTML = isAudioEnabled ? Icons.mic : Icons.micOff;
    if (videoStatus) videoStatus.innerHTML = isVideoEnabled ? Icons.cam : Icons.camOff;
}
