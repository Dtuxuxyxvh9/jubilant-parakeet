'use strict';

const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

// Isolated data dir for every test process.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'musicbot-test-'));

const ids = {
    guild: '111111111111111111',
    user: '222222222222222222',
    bot: '333333333333333333',
    voice: '444444444444444444',
    text: '555555555555555555',
};

function fakeMember(id = ids.user, bot = false) {
    return { id, user: { id, bot }, guild: { id: ids.guild } };
}

function makeSong(n, extra = {}) {
    return {
        name: `Song ${n}`,
        url: `https://www.youtube.com/watch?v=vid${String(n).padStart(8, '0')}`,
        duration: 180 + n,
        isLive: false,
        thumbnail: `https://i.ytimg.com/vi/vid${n}/hqdefault.jpg`,
        uploader: { name: `Artist ${n}` },
        source: 'youtube',
        user: { id: ids.user, bot: false },
        ...extra,
    };
}

function makeTrack(n, extra = {}) {
    const id = `vid${String(n).padStart(8, '0')}`;
    return {
        track: `encoded-${n}`,
        title: `Song ${n}`,
        uri: `https://www.youtube.com/watch?v=${id}`,
        identifier: id,
        length: (180 + n) * 1000,
        isStream: false,
        isSeekable: true,
        thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        author: `Artist ${n}`,
        sourceName: 'youtube',
        requester: { id: ids.user, bot: false },
        ...extra,
    };
}

const t = (key, vars = {}) => `${key}${Object.keys(vars).length ? JSON.stringify(vars) : ''}`;
t.lang = 'en';

module.exports = { ids, fakeMember, makeSong, makeTrack, t };
