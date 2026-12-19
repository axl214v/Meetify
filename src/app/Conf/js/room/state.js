// Room page: shared state, the guest session and small helpers.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
const API_BASE = window.location.origin;
const SOCKET_URL = window.location.origin;

// State
let socket = null;
let localStream = null;
let screenStream = null;
let peers = {};
// Screen share rides on its own transceiver next to the camera: sender per peer, and the first stream
// a peer sends us is its camera stream (anything else with video is its screen)
let screenSenders = {};
let camStreams = {};
// ICE candidates that arrive before the remote description is set (addIceCandidate would throw)
let pendingCandidates = {};

async function flushPendingCandidates(userId) {
    const queued = pendingCandidates[userId] || [];
    delete pendingCandidates[userId];
    for (const c of queued) {
        try { await peers[userId].addIceCandidate(new RTCIceCandidate(c)); }
        catch (e) { console.warn('addIceCandidate failed:', e); }
    }
}
let conferenceId = null;
let inviteCode = null;   // short-link code, known to the host and participants

// Guest (no account): the token from the join page lives in sessionStorage, never in a cookie
const GUEST_KEY = 'meetify-guest';
let guestSession = null;     // { token, conferenceId, userId, name } when this tab joined as a guest
let guestConference = null;  // room details from /api/guest/session
function readGuestSession() {
    try {
        const g = JSON.parse(sessionStorage.getItem(GUEST_KEY) || 'null');
        return g && g.token && String(g.conferenceId) === String(conferenceId) ? g : null;
    } catch { return null; }
}
function clearGuestSession() { try { sessionStorage.removeItem(GUEST_KEY); } catch {} }
const guestHeaders = () => ({ Authorization: `Bearer ${guestSession.token}` });
// Where to go when the call is over: guests have no conference list
const homeUrl = () => (guestSession ? '/' : 'conf.html');
// Offer collisions: both sides must pick the same loser. Numeric ids compare as numbers, guest ids as text.
function idPrecedes(a, b) {
    const na = Number(a), nb = Number(b);
    return Number.isNaN(na) || Number.isNaN(nb) ? String(a) < String(b) : na < nb;
}
let currentUser = null;
let chat = null;
let isAudioEnabled = true;
let isVideoEnabled = true;
let isScreenSharing = false;
let roomTimer = null;
let startTime = null;
let unreadMessages = 0;
let joinedConference = false;
let leaving = false;          // the person is leaving: nothing may reconnect, rebuild or retry any more
let resyncing = false;        // a room-participants answer is being applied
let resyncQueued = null;      // a newer answer that arrived meanwhile
const resilience = { offline: false, serverDown: false, sfuDown: false, stuck: false, stuckTimer: null, listening: false };
const resilienceTimers = new Set();   // retry timers (SFU rebuild, peer re-create): all cleared when leaving
const recreateTries = {};             // userId -> how many times we re-created a lost peer (99 = they left)
const roomMembers = new Set();   // String(userId) of everybody else in the room, as told by the server
const raisedHands = new Set();   // String(userId) of everybody whose hand is up (told by the server, never stored)
let lastParticipants = [];     // last list shown in the participants panel (re-rendered when hands change)
let pttActive = false;         // Space is held and the microphone is on only because of it
const REACTION_LABELS = { 'thumbs-up': t('Thumbs up'), clap: t('Clap'), heart: t('Heart'), laugh: t('Laugh'), surprise: t('Surprise'), question: t('Question') };
let redirecting = false;      // the page is being sent elsewhere (no access): do not open the lobby
let mediaReady = false;       // the lobby stream has been applied once (a socket reconnect must not reset mute)
let lobbyChoice = { audio: true, video: true };   // microphone / camera switches chosen in the lobby
const remoteMediaStates = {};
const roomScreenShareState = new Set();

// Pin / spotlight state
const pinnedTiles = new Set();

// Camera flip/rotate state (local preview only — does not affect transmitted stream)
let flipH    = false;
let flipV    = false;
let rotated  = false;

function applyVideoFlip() {
    const vid = document.getElementById('localVideo');
    if (!vid) return;
    vid.classList.toggle('flip-h',      flipH);
    vid.classList.toggle('flip-v',      flipV);
    vid.classList.toggle('rotate-land', rotated);

    // When rotating 90°, scale up so rotated content fills the element's bounding box (no black bars)
    if (rotated) {
        const w = vid.offsetWidth  || 160;
        const h = vid.offsetHeight || 90;
        vid.style.setProperty('--rot-scale', Math.max(w / h, h / w));
    } else {
        vid.style.removeProperty('--rot-scale');
    }

    document.getElementById('flipHBtn')?.classList.toggle('active', flipH);
    document.getElementById('flipVBtn')?.classList.toggle('active', flipV);
    document.getElementById('rotateBtn')?.classList.toggle('active', rotated);
}

// Conference mode ('p2p' | 'sfu')
let conferenceMode = 'p2p';

// SFU state (only used for Group calls)
let sfuSocket        = null;
let sfuDevice        = null;
let sfuServerFingerprints = null; // DTLS fingerprints of the media server, shown in the security panel
let sfuSendTransport = null;
let sfuRecvTransport = null;
const sfuProducers   = {};   // { audio, video, screen }
const sfuConsumers   = {};   // consumerId -> consumer
const sfuProdInfo    = {};   // producerId -> { userId, userName, kind }
const remoteStreams   = {};  // userId -> MediaStream

// Host / moderation state
let isHost = false;
let hostId = null;
let coHosts = new Set();
let roomLocked = false, waitingRoomOn = false;   // told by the server (the setting itself is stored, the lock is not)
let allowRecording = false;                      // host setting: members may record
const recordingUsers = new Map();                // String(userId) -> name of everybody who records right now (told by the server)
let recTimer = null, recStartCheck = null;
let waitingPeople = [];                          // people at the door, only filled for the host and co-hosts
const notifiedWaiting = new Set();               // one notice per person
let chatBanned = new Set();
const isModerator = () => isHost || coHosts.has(currentUser?.id);

// WebRTC Configuration — populated from server on join
let rtcConfig = { iceServers: [] };

function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
    return null;
}
