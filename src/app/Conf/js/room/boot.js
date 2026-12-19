// Room page: what runs once everything above is defined.
// One of the files in Conf/js/room/; they share one global scope and load in the order listed in conf_room.html.
window.closeSidebar = closeSidebar;
window.sendMessage = sendMessage;
window.togglePin = togglePin;
window.toggleStrip = toggleStrip;

// CSS lays the grid out by tile count
(() => {
    const grid = document.getElementById('videoGrid');
    if (!grid) return;
    const sync = () => { grid.dataset.count = String(grid.querySelectorAll(':scope > .video-container').length); };
    new MutationObserver(sync).observe(grid, { childList: true });
    sync();
})();
