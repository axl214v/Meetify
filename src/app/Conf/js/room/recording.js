// Room page: local recording and picture-in-picture.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// ---- Local recording ---------------------------------------------------------
// The file is made and saved in this browser (conf_recorder.js). The server only keeps the "REC" mark so that
// everybody in the room can see who records.

const mayRecord = () => !guestSession && Recorder.supported() && (isModerator() || allowRecording);

function recorderSources() {
    const videos = [];
    const seen = new Set();
    document.querySelectorAll('#videoGrid .video-container, #filmstrip .video-container').forEach(tile => {
        const el = tile.querySelector('video');
        if (!el || seen.has(tile)) return;
        seen.add(tile);
        const own = tile.id === 'localVideoContainer';
        videos.push({
            el,
            name: own ? (currentUser?.username || 'You') : (tile.querySelector('.participant-name')?.textContent || 'Participant'),
            screen: tile.classList.contains('screen-tile'),
            camOff: tile.classList.contains('cam-off')
        });
    });
    return { videos, audioStreams: [localStream, ...Object.values(remoteStreams)].filter(Boolean) };
}

const clock = (ms) => {
    const s = Math.floor(ms / 1000), p = (n) => String(n).padStart(2, '0');
    return `${p(Math.floor(s / 60))}:${p(s % 60)}`;
};

function renderRecording(refreshList = true) {
    const chip = document.getElementById('recChip');
    const names = Array.from(recordingUsers.values());
    chip.hidden = names.length === 0;
    document.getElementById('recChipText').textContent =
        names.length === 1 ? t('REC · {name}', { name: names[0] }) : tn(names.length, 'REC · {n} person', 'REC · {n} people');
    chip.title = names.length ? t('Recording on their own device: {names}', { names: names.join(', ') }) : '';
    const btn = document.getElementById('recBtn');
    btn.hidden = !(mayRecord() || Recorder.isRecording());
    document.getElementById('recBtnText').textContent =
        Recorder.isRecording() ? t('Stop recording ({time})', { time: clock(Recorder.elapsed()) }) : t('Record on this device');
    if (refreshList && lastParticipants.length) renderParticipants(lastParticipants);
}

function onUserRecording(userId, userName, recording) {
    const id = String(userId);
    const mine = id === String(currentUser?.id);
    if (recording) {
        recordingUsers.set(id, userName);
        if (!mine) showNotification(t('{name} started recording on their device', { name: userName }), 'warning');
    } else if (recordingUsers.delete(id) && !mine) {
        showNotification(t('{name} stopped recording', { name: userName }), 'info');
    }
    if (mine && recStartCheck) { clearTimeout(recStartCheck); recStartCheck = null; }
    renderRecording();
}

// After a (re)join the server's list is the truth. Our own recording, if any, is put right: a reload lost it
// (mark removed), a restarted backend forgot it (mark sent again).
function setRecordingFromState(list) {
    recordingUsers.clear();
    for (const r of Array.isArray(list) ? list : []) recordingUsers.set(String(r.userId), r.userName);
    const me = String(currentUser?.id);
    if (recordingUsers.has(me) && !Recorder.isRecording()) socket?.emit('recording-stop');
    else if (!recordingUsers.has(me) && Recorder.isRecording()) announceRecording();
    renderRecording();
}
// Tell the room, and make sure the room really shows the mark: no mark, no recording. The server may refuse
// (the host switched it off a moment ago, or the role is gone after a rejoin).
// A fresh recording that is refused is thrown away; one that ran with the mark before keeps what it has.
function announceRecording(fresh = false) {
    socket?.emit('recording-start');
    if (recStartCheck) clearTimeout(recStartCheck);
    recStartCheck = setTimeout(() => {
        recStartCheck = null;
        if (Recorder.isRecording() && !recordingUsers.has(String(currentUser?.id))) {
            Recorder.stop('refused', { discard: fresh });
            if (fresh) showNotification(t('You are not allowed to record in this room.'), 'error');
        }
    }, 3000);
}

function onRecorderStop(reason, saved) {
    clearInterval(recTimer); recTimer = null;
    if (recStartCheck) { clearTimeout(recStartCheck); recStartCheck = null; }
    socket?.emit('recording-stop');
    renderRecording();
    if (reason === 'refused') {
        if (!Recorder.lastEmpty()) showNotification(t('Recording stopped: you may no longer record in this room. What was recorded is saved.'), 'warning', 6000);
        return;
    }
    showNotification(saved ? t('Recording saved on your device.') : t('The recording could not be saved completely.'), saved ? 'info' : 'error');
}

async function startRecording() {
    if (!mayRecord() || Recorder.isRecording()) return;
    const ok = await showConfirm(t('Everyone in the room will see that you are recording. The file is saved on your device and is never sent to Meetify.'), t('Record'), 'primary');
    if (!ok) return;
    let started;
    try {
        started = await Recorder.start({
            getSources: recorderSources,
            label: `room${conferenceId}`,
            onStop: onRecorderStop,
            onMemoryWarning: () => showNotification(t('This long recording is kept in memory. Stop and save it soon.'), 'warning')
        });
    } catch (err) {
        console.warn('Recording failed to start:', err);
        showNotification(t('Recording is not available in this browser.'), 'error');
        return;
    }
    if (!started) return;   // the file dialog was cancelled
    announceRecording(true);
    recTimer = setInterval(() => renderRecording(false), 1000);
    showNotification(t('Recording. Stop it before you close this tab, or the file is lost.'), 'info', 6000);
    renderRecording();
}

function setupRecording() {
    document.getElementById('recBtn').addEventListener('click', (e) => {
        e.stopPropagation();
        closeReactMenu();
        if (Recorder.isRecording()) Recorder.stop('stop');
        else startRecording();
    });
    renderRecording();
}

// ---- Picture-in-picture --------------------------------------------------------
// The picture of one person in a small floating window, so the call stays visible while another tab or app is
// in front. The click on the menu item is the user gesture the browser asks for.

const pipSupported = () => !!document.pictureInPictureEnabled && typeof HTMLVideoElement.prototype.requestPictureInPicture === 'function';

/** The pinned person, else the one who is talking, else the first with a live picture. Never yourself. */
function pickPipVideo() {
    const tiles = Array.from(document.querySelectorAll('#videoGrid .video-container, #filmstrip .video-container'))
        .filter(t => t.id !== 'localVideoContainer' && !t.classList.contains('screen-tile'));
    const live = (t) => { const v = t.querySelector('video'); return v && v.readyState >= 2 && v.videoWidth > 0 && !t.classList.contains('cam-off') ? v : null; };
    for (const pick of [t => t.classList.contains('pinned'), t => t.classList.contains('speaking'), () => true]) {
        const hit = tiles.filter(pick).map(live).find(Boolean);
        if (hit) return hit;
    }
    return null;
}

function renderPip() {
    const btn = document.getElementById('pipBtn');
    btn.hidden = !pipSupported();
    document.getElementById('pipBtnIcon').innerHTML = Icons.pip;
    document.getElementById('pipBtnText').textContent = document.pictureInPictureElement ? t('Close picture-in-picture') : t('Picture-in-picture');
}

async function togglePip() {
    try {
        if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return; }
        const video = pickPipVideo();
        if (!video) { showNotification(t('Nobody to show yet'), 'info'); return; }
        await video.requestPictureInPicture();
    } catch (err) {
        console.warn('Picture-in-picture failed:', err);
    }
    renderPip();
}

function setupPip() {
    document.getElementById('pipBtn').addEventListener('click', (e) => { e.stopPropagation(); closeReactMenu(); togglePip(); });
    document.addEventListener('enterpictureinpicture', renderPip, true);
    document.addEventListener('leavepictureinpicture', renderPip, true);
    renderPip();
}
