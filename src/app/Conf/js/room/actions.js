// Room page: moderation actions, reports, leaving and reload.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// ============================================================
// Moderation actions (called from participant list HTML)
// ============================================================

function toggleModMenu(btn, targetUserId) {
    document.querySelectorAll('.mod-menu').forEach(m => {
        if (m.id !== `mod-menu-${targetUserId}`) m.style.display = 'none';
    });
    const menu = document.getElementById(`mod-menu-${targetUserId}`);
    if (!menu) return;
    const isOpen = menu.style.display === 'block';
    menu.style.display = isOpen ? 'none' : 'block';

    if (!isOpen) {
        const closeOutside = (e) => {
            if (!btn.closest('.mod-menu-wrap').contains(e.target)) {
                menu.style.display = 'none';
                document.removeEventListener('click', closeOutside);
            }
        };
        setTimeout(() => document.addEventListener('click', closeOutside), 0);
    }
}

function closeAllModMenus() {
    document.querySelectorAll('.mod-menu').forEach(m => m.style.display = 'none');
}

function hostForceMute(targetUserId, type) {
    closeAllModMenus();
    const payload = { conferenceId, targetUserId };
    if (type === 'audio') payload.audio = false;
    else if (type === 'video') payload.video = false;
    else if (type === 'screen') payload.screen = false;
    socket?.emit('host:force-media', payload);
}

function hostChatBan(targetUserId, banned) {
    closeAllModMenus();
    socket?.emit('host:chat-ban', { conferenceId, targetUserId, banned });
    // Optimistic update — confirmed via user-chat-banned broadcast.
    // The menu passes the id as text; user ids are numbers, guest ids ("g:...") stay text.
    const id = String(targetUserId).startsWith('g:') ? targetUserId : Number(targetUserId);
    if (banned) chatBanned.add(id);
    else chatBanned.delete(id);
    loadParticipants();
}

async function hostKick(targetUserId, targetName) {
    closeAllModMenus();
    const confirmed = await showConfirm(t('Kick {name} from the conference?', { name: targetName }), t('Kick'), 'danger');
    if (!confirmed) return;
    socket?.emit('host:kick', { conferenceId, targetUserId });
}

async function hostKickAndReport(targetUserId, targetName) {
    closeAllModMenus();
    const confirmed = await showConfirm(t('Kick {name} from the conference?', { name: targetName }), t('Kick'), 'danger');
    if (!confirmed) return;
    socket?.emit('host:kick', { conferenceId, targetUserId });
    openReport(targetUserId, targetName);
}

async function hostBlock(targetUserId, targetName) {
    closeAllModMenus();
    const confirmed = await showConfirm(t('Remove {name} and block them from all your rooms? You can unblock them in your profile.', { name: targetName }), t('Block'), 'danger');
    if (!confirmed) return;
    socket?.emit('host:block', { targetUserId });
}

// Report a person, or the whole room when there is no target. Only what the reporter chooses is sent.
function openReport(targetUserId, targetName) {
    window.Report.open({
        conferenceId,
        targetUserId,
        targetName,
        headers: guestSession ? guestHeaders() : {},
        chatLines: () => (chat?.messages || []).slice(-20).map(m => ({ name: m.userName, text: m.message })),
        frame: () => Recorder.snapshot(recorderSources()),
        onSent: () => showNotification(t('Report sent. Thank you.'), 'success')
    });
}

function hostPromoteCoHost(targetUserId) {
    closeAllModMenus();
    socket?.emit('host:promote-co-host', { conferenceId, targetUserId });
}

function hostDemoteCoHost(targetUserId) {
    closeAllModMenus();
    socket?.emit('host:demote-co-host', { conferenceId, targetUserId });
}

async function leaveConference() {
    const confirmed = await showConfirm(t('Leave this conference?'), t('Leave'), 'danger');
    if (!confirmed) return;

    await Recorder.stop('leave');   // the file is written before the tracks go
    teardownResilience();
    if (roomTimer) clearInterval(roomTimer);
    if (localStream) localStream.getTracks().forEach(track => track.stop());
    if (screenStream) screenStream.getTracks().forEach(track => track.stop());

    Object.values(peers).forEach(peer => peer.close());
    peers = {};
    cleanupSfu();
    stopQualityMonitor();

    if (socket) {
        socket.emit('leave-conference', { conferenceId });
        socket.disconnect();
    }

    if (guestSession) {
        clearGuestSession();   // nothing to tell the REST side: guests are not members
    } else {
        await fetch(`${API_BASE}/api/conferences/${conferenceId}/leave`, {
            method: 'POST',
            credentials: 'include'
        }).catch(() => {});
    }

    window.location.href = homeUrl();
}

// A reload of the room page must not lock a member out. Closing the page tells the server "I left" (below),
// and an unlisted room lets nobody back in without the invite code. The code the page already holds is kept
// for this tab for one minute, so the reloaded page can join again. Never the password: a room with a
// password asks for it again, as before.
const REJOIN_KEY = 'meetify-rejoin';
function rememberForReload() {
    if (guestSession || !inviteCode) return;
    try { sessionStorage.setItem(REJOIN_KEY, JSON.stringify({ id: String(conferenceId), code: inviteCode, t: Date.now() })); } catch { /* private window */ }
}
async function rejoinAfterReload() {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(REJOIN_KEY) || 'null'); sessionStorage.removeItem(REJOIN_KEY); } catch { /* ignore */ }
    if (!saved || saved.id !== String(conferenceId) || Date.now() - saved.t > 60000) return;
    await new Promise(r => setTimeout(r, 400));   // let the "I left" of the old page arrive first
    await fetch(`${API_BASE}/api/conferences/${encodeURIComponent(conferenceId)}/join`, {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: saved.code })
    }).catch(() => {});
}

let reloading = false;   // the Reload button of the network banner: the person is not leaving
function onPageGone() {
    if (leaving) return;
    KeepAwake.stop();
    Recorder.stop('leave');
    leaving = true;   // closing the page: no reconnect attempts while it goes away
    if (joinedConference && conferenceId && !guestSession && !reloading) {
        rememberForReload();
        navigator.sendBeacon(`${API_BASE}/api/conferences/${conferenceId}/leave`);
    }
    if (socket) socket.disconnect();
}
window.addEventListener('beforeunload', (e) => {
    // A recording that is not stopped is lost with the tab: the browser asks first, and nothing is torn down
    // until the page really goes (pagehide below).
    if (!leaving && Recorder.isRecording()) { e.preventDefault(); e.returnValue = ''; return; }
    onPageGone();
});
// phones do not always fire beforeunload; a page kept in the back/forward cache is not gone
window.addEventListener('pagehide', (e) => { if (!e.persisted) onPageGone(); });
