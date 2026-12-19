// AUDIT.md must not drift from the code, and security.txt must point at pages that exist.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const roomScripts = () => fs.readdirSync(path.join(__dirname, '..', 'src', 'app', 'Conf', 'js', 'room')).map(f => `src/app/Conf/js/room/${f}`);
const audit = read('AUDIT.md');

test('every file the tour names exists', () => {
    const files = audit.match(/`(?:src\/app|tests|tools)\/[\w./-]+\.\w+`/g).map(f => f.slice(1, -1));
    assert.ok(files.length > 15);
    for (const file of files) assert.ok(fs.existsSync(path.join(ROOT, file)), file);
});

test('every socket event of the client is in the tour', () => {
    const code = roomScripts().map(read).join('\n') + read('src/app/js/notifications.js') + read('src/app/Conf/components/chat.js');
    const events = new Set([...code.matchAll(/(?:(?:socket|sfuSocket)\??\.(?:emit|on|once)\(|sfuSocketAck\()\s*'([^']+)'/g)].map(m => m[1]));
    assert.ok(events.size > 50);
    const builtIn = new Set(['connect', 'connect_error', 'disconnect']);
    const missing = [...events].filter(e => !builtIn.has(e) && !audit.includes('`' + e + '`'));
    assert.deepEqual(missing, []);
});

test('security.txt points at pages that are served', () => {
    const txt = read('src/app/.well-known/security.txt');
    for (const field of ['Policy', 'Acknowledgments']) {
        const url = new URL(new RegExp(`^${field}: (.+)$`, 'm').exec(txt)[1]);
        const page = read('src/app' + url.pathname);
        if (url.hash) assert.ok(page.includes(`id="${url.hash.slice(1)}"`), url.href);
    }
});

test('error reports carry no invite code and no link token', () => {
    const source = /function hideSecrets[\s\S]*?\n}\n/.exec(read('src/app/err/error-logger.js'))[0];
    const hide = vm.runInNewContext(`(${source})`);
    for (const text of [
        'https://meetify.cc/auth/resetpass-confirm.html?token=abc123DEF',
        'https://meetify.cc/auth/verify-email.html?x=1&token=abc123DEF',
        'https://meetify.cc/auth/Auth.html?next=%2Fauth%2Fverify-email.html%3Ftoken%3Dabc123DEF',
        'https://meetify.cc/r/abc123DEF',
        'https://meetify.cc/auth/Auth.html?next=%2Fr%2Fabc123DEF',
        'Error at https://meetify.cc/auth/resetpass-confirm.html?token=abc123DEF:10:5',
    ]) assert.ok(!hide(text).includes('abc123DEF'), hide(text));
    assert.equal(hide('https://meetify.cc/Conf/pages/conf_room.html?id=7'), 'https://meetify.cc/Conf/pages/conf_room.html?id=7');
    assert.equal(hide(undefined), undefined);
});
