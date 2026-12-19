// The room page's script is several plain files sharing one global scope: every file the page loads exists, none is
// forgotten, and no name is declared twice (a second declaration would silently win, or stop a whole file).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const APP = path.join(__dirname, '..', 'src', 'app');
const page = fs.readFileSync(path.join(APP, 'Conf/pages/conf_room.html'), 'utf8');
const listed = [...page.matchAll(/<script src="\/Conf\/js\/room\/([\w-]+\.js)"><\/script>/g)].map(m => m[1]);

test('the page loads exactly the files in Conf/js/room, state first and boot last', () => {
    assert.deepEqual([...listed].sort(), fs.readdirSync(path.join(APP, 'Conf/js/room')).sort());
    assert.equal(listed[0], 'state.js');
    assert.equal(listed.at(-1), 'boot.js');
});

test('each file parses, and no top-level name is declared twice', () => {
    const seen = new Map();
    for (const file of listed) {
        const code = fs.readFileSync(path.join(APP, 'Conf/js/room', file), 'utf8');
        new Function(code);   // a syntax error throws here
        for (const m of code.matchAll(/^(?:async )?(?:function|const|let|var|class) +([A-Za-z_$][\w$]*)/gm)) {
            assert.equal(seen.get(m[1]), undefined, `${m[1]} is declared in ${seen.get(m[1])} and ${file}`);
            seen.set(m[1], file);
        }
    }
    assert.ok(seen.size > 150);
});

test('the room page has no inline styles block and no inline handlers', () => {
    assert.ok(!/<style[\s>]/.test(page));
    assert.ok(!/\son\w+="/.test(page));
});
