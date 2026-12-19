// Room page: the network banner and online/offline.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// ============================================================
// Network banner and browser online/offline events
// ============================================================

function updateNetBanner() {
    const el = document.getElementById('netBanner');
    if (!el) return;
    let text = '';
    if (resilience.offline) text = t('You are offline. The call comes back when the network does.');
    else if (resilience.serverDown) text = t('Connection to the server lost. Reconnecting…');
    else if (resilience.sfuDown) text = t('Reconnecting to the group call…');

    if (text && !resilience.stuckTimer && !resilience.stuck) {
        // still down after a minute: offer a reload
        resilience.stuckTimer = setTimeout(() => { resilience.stuck = true; updateNetBanner(); }, 60000);
    }
    if (!text) {
        clearTimeout(resilience.stuckTimer);
        resilience.stuckTimer = null;
        resilience.stuck = false;
    }
    document.getElementById('netBannerText').textContent = text;
    document.getElementById('netBannerReload').hidden = !(text && resilience.stuck);
    el.hidden = !text;
}

function onBrowserOffline() {
    resilience.offline = true;
    updateNetBanner();
}

function onBrowserOnline() {
    resilience.offline = false;
    updateNetBanner();
    if (leaving) return;
    // The signaling connection may be dead without the browser knowing: close it so it reconnects
    // now instead of after the ping timeout (the server keeps our place during its grace period)
    if (socket?.connected) { try { socket.io.engine.close(); } catch { /* already closing */ } }
    // already known to be down: do not wait for the next retry (they are up to 5 s apart)
    else if (socket) { try { socket.disconnect(); socket.connect(); } catch { /* next retry will do */ } }
    if (conferenceMode === 'sfu' && sfuSendTransport && !sfuHealthy()) rebuildSfu();
}

function startNetworkWatch() {
    if (resilience.listening) return;
    resilience.listening = true;
    window.addEventListener('offline', onBrowserOffline);
    window.addEventListener('online', onBrowserOnline);
    document.getElementById('netBannerReload')?.addEventListener('click', () => { reloading = true; window.location.reload(); });
    if (!navigator.onLine) onBrowserOffline();
}

/** Stop every retry, timer and listener: the person is leaving (or was removed). */
function teardownResilience() {
    KeepAwake.stop();
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    leaving = true;
    window.removeEventListener('offline', onBrowserOffline);
    window.removeEventListener('online', onBrowserOnline);
    resilience.listening = false;
    resilienceTimers.forEach(clearTimeout);
    resilienceTimers.clear();
    Speaking.stopAll();
    clearTimeout(resilience.stuckTimer);
    resilience.stuckTimer = null;
    Object.values(peers).forEach(clearPeerTimers);
    const banner = document.getElementById('netBanner');
    if (banner) banner.hidden = true;
}
