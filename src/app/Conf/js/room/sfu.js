// Room page: Group calls through the media server (mediasoup).
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
// ============================================================
// SFU (mediasoup) — Group call implementation
// ============================================================

// Flag set when mediasoup-ready fires (whether Device loaded or not).
// Prevents waitForMediasoup() hanging if the event already fired.
let _msoupReadyFired = false;
window.addEventListener('mediasoup-ready', () => { _msoupReadyFired = true; }, { once: true });

function socketAck(event, data) {
    return new Promise(resolve => socket.emit(event, data, resolve));
}

function sfuSocketAck(event, data) {
    return new Promise(resolve => sfuSocket.emit(event, data, resolve));
}

function waitForMediasoup(timeout = 8000) {
    // Already ready (loaded or failed)
    if (window.MediasoupDevice || _msoupReadyFired) return Promise.resolve();
    return new Promise(resolve => {
        const t = setTimeout(resolve, timeout);
        window.addEventListener('mediasoup-ready', () => { clearTimeout(t); resolve(); }, { once: true });
    });
}

async function initSfu() {
    await waitForMediasoup();
    if (!window.MediasoupDevice) {
        showNotification(t('mediasoup-client failed to load — Group call unavailable'), 'error');
        return;
    }

    // 0. Get SFU server address + short-lived token from main backend
    const { url: sfuUrl, token: sfuToken, error: cfgErr } =
        await socketAck('sfu:get-server-config', { conferenceId });
    if (cfgErr) throw new Error(`SFU config error: ${cfgErr}`);

    // Connect directly to the SFU server
    sfuSocket = window.io(sfuUrl, {
        auth:       { token: sfuToken },
        transports: ['websocket'],
        path:       '/sfu/',
        // a dropped SFU connection lost its server-side session: rebuildSfu() starts a new one with a fresh token
        reconnection: false
    });
    const thisSfuSocket = sfuSocket;
    sfuSocket.on('disconnect', (reason) => {
        if (leaving || sfuSocket !== thisSfuSocket || reason === 'io client disconnect') return;
        rebuildSfu();
    });
    await new Promise((resolve, reject) => {
        sfuSocket.once('connect', resolve);
        sfuSocket.once('connect_error', err => reject(new Error(`SFU connect failed: ${err.message}`)));
    });

    sfuDevice = new window.MediasoupDevice();

    // 1. Get router RTP capabilities and load device
    const { rtpCapabilities, error: capErr } = await sfuSocketAck('sfu:get-rtp-capabilities', { conferenceId });
    if (capErr) throw new Error(capErr);
    await sfuDevice.load({ routerRtpCapabilities: rtpCapabilities });

    // 2. Create send transport and wire its events before producing
    const sendParams = await sfuSocketAck('sfu:create-transport', { conferenceId });
    if (sendParams.error) throw new Error(sendParams.error);

    sfuServerFingerprints = sendParams.dtlsParameters?.fingerprints || null;
    sfuSendTransport = sfuDevice.createSendTransport(sendParams);
    watchSfuTransport(sfuSendTransport);
    sfuSendTransport.on('connect', ({ dtlsParameters }, cb, eb) => {
        sfuSocketAck('sfu:connect-transport', { transportId: sfuSendTransport.id, dtlsParameters })
            .then(() => cb()).catch(eb);
    });
    sfuSendTransport.on('produce', async ({ kind, rtpParameters, appData }, cb, eb) => {
        const { id, error } = await sfuSocketAck('sfu:produce', {
            transportId: sfuSendTransport.id, kind, rtpParameters, appData
        });
        if (error) return eb(new Error(error));
        cb({ id });
    });

    // 3. Produce local audio and video
    const audioTrack = localStream.getAudioTracks()[0];
    const videoTrack = localStream.getVideoTracks()[0];
    if (audioTrack) sfuProducers.audio = await sfuSendTransport.produce({ track: audioTrack });
    if (videoTrack) sfuProducers.video = await sfuSendTransport.produce({ track: videoTrack });

    // 4. Create recv transport and wire connect event before consuming
    const recvParams = await sfuSocketAck('sfu:create-transport', { conferenceId });
    if (recvParams.error) throw new Error(recvParams.error);

    sfuRecvTransport = sfuDevice.createRecvTransport(recvParams);
    watchSfuTransport(sfuRecvTransport);
    sfuRecvTransport.on('connect', ({ dtlsParameters }, cb, eb) => {
        sfuSocketAck('sfu:connect-transport', { transportId: sfuRecvTransport.id, dtlsParameters })
            .then(() => cb()).catch(eb);
    });

    // 5. React to new producers (others who join later or start screen share).
    //    Subscribed before get-producers so nothing announced in between is lost.
    sfuSocket.on('sfu:new-producer', info => { sfuConsume(info); });

    // 6. Consume all existing producers in the room
    const { producers } = await sfuSocketAck('sfu:get-producers', { conferenceId });
    for (const info of producers) await sfuConsume(info);

    // 7. Handle producers closed remotely (user left or stopped screen share)
    sfuSocket.on('sfu:producer-closed', ({ producerId }) => {
        const info = sfuProdInfo[producerId];
        if (!info) return;

        const { userId, consumerId, isScreen } = info;
        delete sfuProdInfo[producerId];

        const consumer = sfuConsumers[consumerId];
        const stream   = remoteStreams[userId];
        if (consumer && stream && consumer.track && !isScreen) {
            stream.removeTrack(consumer.track);
        }
        if (consumer) { consumer.close(); delete sfuConsumers[consumerId]; }
        if (isScreen) { removeScreenTile(userId); return; }

        const stillHasProducer = Object.values(sfuProdInfo).some(pi => pi.userId === userId && !pi.isScreen);
        if (!stillHasProducer) {
            document.getElementById(`video-${userId}`)?.remove();
            pinnedTiles.delete(String(userId));
            applyPinLayout();
            updateParticipantCount();
            delete remoteStreams[userId];
        }
    });

    // 8. Handle consumer closed server-side
    sfuSocket.on('sfu:consumer-closed', ({ consumerId }) => {
        const consumer = sfuConsumers[consumerId];
        if (!consumer) return;
        const prodEntry = Object.entries(sfuProdInfo).find(([, i]) => i.consumerId === consumerId);
        if (prodEntry) {
            const [producerId, info] = prodEntry;
            const stream = remoteStreams[info.userId];
            if (stream && consumer.track && !info.isScreen) stream.removeTrack(consumer.track);
            if (info.isScreen) removeScreenTile(info.userId);
            delete sfuProdInfo[producerId];
        }
        consumer.close();
        delete sfuConsumers[consumerId];
    });
}

const sfuConsuming = new Set(); // producerIds being consumed right now

async function sfuConsume({ producerId, userId, userName, kind, appData }) {
    // The same producer can arrive from get-producers and from sfu:new-producer
    if (sfuProdInfo[producerId] || sfuConsuming.has(producerId)) return;
    sfuConsuming.add(producerId);
    try {
        // The server checks router.canConsume() and answers with an error if it fails
        const params = await sfuSocketAck('sfu:consume', {
            transportId:     sfuRecvTransport.id,
            producerId,
            rtpCapabilities: sfuDevice.rtpCapabilities,
            conferenceId
        });
        if (params.error) { console.error('[SFU] consume error:', params.error); return; }

        const consumer = await sfuRecvTransport.consume(params);
        sfuConsumers[consumer.id] = consumer;
        // A screen is the sender's second video (or its only one while the camera is off and a share was announced)
        const hasCamera = Object.values(sfuProdInfo).some(i => i.userId === userId && i.kind === 'video' && !i.isScreen);
        const isScreen = kind === 'video' &&
            !!(appData?.share || params.appData?.share || hasCamera || roomScreenShareState.has(userId));
        sfuProdInfo[producerId] = { userId, userName, kind, isScreen, consumerId: consumer.id };

        await sfuSocketAck('sfu:resume-consumer', { consumerId: consumer.id });

        if (isScreen) {
            addScreenTile(userId, new MediaStream([consumer.track]), userName);
            return;
        }

        // Group audio+video into one MediaStream per user, then render (or update) their tile
        if (!remoteStreams[userId]) remoteStreams[userId] = new MediaStream();
        remoteStreams[userId].addTrack(consumer.track);
        addRemoteVideo(userId, remoteStreams[userId], userName);
    } catch (err) {
        console.error('[SFU] consume failed:', err);
    } finally {
        sfuConsuming.delete(producerId);
    }
}
