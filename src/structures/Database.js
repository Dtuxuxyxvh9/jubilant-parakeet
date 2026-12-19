const BetterSqlite3 = require('better-sqlite3');
const path = require('path');

const db = new BetterSqlite3(path.join(process.cwd(), 'database.db'));


db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -32000');
db.pragma('temp_store = MEMORY');
db.pragma('mmap_size = 1073741824');
db.pragma('page_size = 4096');


const serialize = (data) => JSON.stringify(data);
const deserialize = (data, fallback = []) => {
    try {
        if (!data) return fallback;
        return typeof data === 'string' ? JSON.parse(data) : data;
    } catch (e) {
        return fallback;
    }
};

// Prepared statement cache for performance
const stmtCache = new Map();
const getStatement = (sql) => {
    if (!stmtCache.has(sql)) {
        stmtCache.set(sql, db.prepare(sql));
    }
    return stmtCache.get(sql);
};


const tables = [
    {
        name: 'profiles',
        schema: `
            userId TEXT PRIMARY KEY,
            bio TEXT DEFAULT 'No bio set',
            badges TEXT DEFAULT '[]',
            friends TEXT DEFAULT '[]',
            marry TEXT DEFAULT 'None',
            rank TEXT DEFAULT 'User',
            deniedCommands TEXT DEFAULT '[]',
            allowedCommands TEXT DEFAULT '[]'
        `
    },
    {
        name: 'liked',
        schema: `
            userId TEXT PRIMARY KEY,
            songs TEXT DEFAULT '[]'
        `
    },
    {
        name: 'noprefix',
        schema: `
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            userId TEXT,
            guildId TEXT,
            noprefix INTEGER DEFAULT 0,
            expiresAt TEXT
        `
    },
    {
        name: 'blacklist',
        schema: `
            userId TEXT PRIMARY KEY,
            reason TEXT DEFAULT 'No reason provided',
            developer TEXT
        `
    },
    {
        name: 'prefixes',
        schema: `
            guildId TEXT PRIMARY KEY,
            prefix TEXT
        `
    },
    {
        name: 'rankPermissions',
        schema: `
            rank TEXT PRIMARY KEY,
            allowedCommands TEXT DEFAULT '[]',
            deniedCommands TEXT DEFAULT '[]'
        `
    },
    {
        name: 'ignorechannels',
        schema: `
            guildId TEXT,
            channelId TEXT,
            PRIMARY KEY (guildId, channelId)
        `
    },
    {
        name: 'userpreferences',
        schema: `
            userId TEXT PRIMARY KEY,
            musicSource TEXT DEFAULT 'ytsearch'
        `
    },
    {
        name: 'setup',
        schema: `
            guildId TEXT PRIMARY KEY,
            channelId TEXT,
            messageId TEXT,
            voiceChannelId TEXT
        `
    },
    {
        name: 'twofourseven',
        schema: `
            guildId TEXT PRIMARY KEY,
            textId TEXT,
            voiceId TEXT
        `
    },
    {
        name: 'autorole',
        schema: `
            guildId TEXT PRIMARY KEY,
            roles TEXT DEFAULT '[]'
        `
    },
    {
        name: 'voicerole',
        schema: `
            guildId TEXT PRIMARY KEY,
            roleId TEXT,
            voiceChannelId TEXT
        `
    },
    {
        name: 'vcstatus',
        schema: `
            guildId TEXT PRIMARY KEY,
            status TEXT
        `
    },
    {
        name: 'reboot',
        schema: `
            id TEXT PRIMARY KEY,
            channelId TEXT,
            messageId TEXT,
            guildId TEXT
        `
    },
    {
        name: 'invitetracking',
        schema: `
            guildId TEXT PRIMARY KEY,
            enabled INTEGER DEFAULT 0,
            channelId TEXT
        `
    },
    {
        name: 'invites',
        schema: `
            guildId TEXT,
            userId TEXT,
            invites INTEGER DEFAULT 0,
            fake INTEGER DEFAULT 0,
            leaves INTEGER DEFAULT 0,
            bonus INTEGER DEFAULT 0,
            PRIMARY KEY (guildId, userId)
        `
    },
    {
        name: 'giveaways',
        schema: `
            messageId TEXT PRIMARY KEY,
            guildId TEXT,
            channelId TEXT,
            hostId TEXT,
            prize TEXT,
            winnerCount INTEGER,
            endTime INTEGER,
            ended INTEGER DEFAULT 0,
            participants TEXT DEFAULT '[]',
            createdAt INTEGER
        `
    },
    {
        name: 'invite_logs',
        schema: `
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            guildId TEXT,
            userId TEXT,
            inviterId TEXT,
            inviteCode TEXT,
            joinedAt TEXT,
            leftAt TEXT,
            isLeft INTEGER DEFAULT 0,
            isFake INTEGER DEFAULT 0,
            isRejoin INTEGER DEFAULT 0,
            cleared INTEGER DEFAULT 0,
            clearedAt TEXT
        `
    },
    {
        name: 'afk',
        schema: `
            guildId TEXT,
            userId TEXT,
            reason TEXT DEFAULT 'No reason provided',
            since INTEGER NOT NULL,
            PRIMARY KEY (guildId, userId)
        `
    },
    {
        name: 'afk_missed_pings',
        schema: `
            afkScopeId TEXT NOT NULL,
            afkUserId TEXT NOT NULL,
            mentionerId TEXT NOT NULL,
            guildId TEXT,
            channelId TEXT,
            count INTEGER DEFAULT 1,
            lastAt INTEGER,
            PRIMARY KEY (afkScopeId, afkUserId, mentionerId)
        `
    },
    {
        name: 'roleAliases',
        schema: `
            guildId TEXT NOT NULL,
            alias TEXT NOT NULL,
            roleId TEXT NOT NULL,
            PRIMARY KEY (guildId, alias)
        `
    },
    {
        name: 'roleAliasSettings',
        schema: `
            guildId TEXT PRIMARY KEY,
            reqRoleId TEXT
        `
    },
    {
        name: 'automod',
        schema: `
            guildId TEXT PRIMARY KEY,
            antiLink INTEGER DEFAULT 0,
            antiInvite INTEGER DEFAULT 0,
            antiSpam INTEGER DEFAULT 0,
            antiMention INTEGER DEFAULT 0,
            antiCaps INTEGER DEFAULT 0,
            antiEmoji INTEGER DEFAULT 0,
            antiNsfw INTEGER DEFAULT 0,
            maxMentions INTEGER DEFAULT 5,
            maxEmoji INTEGER DEFAULT 10,
            whitelistRoles TEXT DEFAULT '[]',
            whitelistChannels TEXT DEFAULT '[]',
            whitelistUsers TEXT DEFAULT '[]',
            logChannel TEXT,
            action TEXT DEFAULT 'delete',
            heatSettings TEXT DEFAULT '{}',
            punishments TEXT DEFAULT '{}'
        `
    },
    {
        name: 'premium',
        schema: `
            guildId TEXT PRIMARY KEY,
            addedBy TEXT,
            addedAt TEXT,
            expiresAt TEXT
        `
    }
];

tables.forEach(table => {
    db.prepare(`CREATE TABLE IF NOT EXISTS ${table.name} (${table.schema})`).run();

    if (table.name === 'profiles') {
        const columns = db.prepare('PRAGMA table_info(profiles)').all();
        const columnNames = columns.map(c => c.name);
        const required = ['rank', 'deniedCommands', 'allowedCommands'];
        required.forEach(col => {
            if (!columnNames.includes(col)) {
                const type = col === 'rank' ? 'TEXT DEFAULT "User"' : 'TEXT DEFAULT "[]"';
                db.prepare(`ALTER TABLE profiles ADD COLUMN ${col} ${type}`).run();
            }
        });
    }

    if (table.name === 'reboot') {
        const columns = db.prepare('PRAGMA table_info(reboot)').all();
        const columnNames = columns.map(c => c.name);
        if (!columnNames.includes('guildId')) {
            db.prepare('ALTER TABLE reboot ADD COLUMN guildId TEXT').run();
        }
    }

    if (table.name === 'automod') {
        const columns = db.prepare('PRAGMA table_info(automod)').all();
        const columnNames = columns.map(c => c.name);
        if (!columnNames.includes('punishments')) {
            db.prepare('ALTER TABLE automod ADD COLUMN punishments TEXT DEFAULT "{}"').run();
        }
        if (!columnNames.includes('heatSettings')) {
            db.prepare('ALTER TABLE automod ADD COLUMN heatSettings TEXT DEFAULT "{}"').run();
        }
        if (!columnNames.includes('maxEmoji')) {
            db.prepare('ALTER TABLE automod ADD COLUMN maxEmoji INTEGER DEFAULT 10').run();
        }
    }

    if (table.name === 'afk') {
        const columns = db.prepare('PRAGMA table_info(afk)').all();
        const normalizedColumns = columns.map(column => column.name.toLowerCase());
        if (!normalizedColumns.includes('guildid')) {
            const userColumn = columns.find(column => ['userid', 'user_id'].includes(column.name.toLowerCase()));
            if (!userColumn) {
                throw new Error('Cannot migrate legacy afk table: userId column is missing.');
            }

            const guildColumn = columns.find(column => ['guild_id'].includes(column.name.toLowerCase()));
            const reasonColumn = columns.find(column => column.name.toLowerCase() === 'reason');
            const sinceColumn = columns.find(column => ['since', 'timestamp'].includes(column.name.toLowerCase()));
            const migratedAt = Date.now();
            const migrateAfk = db.transaction(() => {
                const rows = db.prepare('SELECT * FROM afk').all();
                db.prepare('ALTER TABLE afk RENAME TO afk_legacy').run();
                db.prepare(`
                    CREATE TABLE afk (
                        guildId TEXT,
                        userId TEXT,
                        reason TEXT DEFAULT 'No reason provided',
                        since INTEGER NOT NULL,
                        PRIMARY KEY (guildId, userId)
                    )
                `).run();

                const insert = db.prepare('INSERT OR REPLACE INTO afk (guildId, userId, reason, since) VALUES (?, ?, ?, ?)');
                for (const row of rows) {
                    if (!row[userColumn.name]) {
                        throw new Error('Cannot migrate legacy afk row: userId is empty.');
                    }
                    insert.run(
                        guildColumn ? row[guildColumn.name] || 'GLOBAL' : 'GLOBAL',
                        row[userColumn.name],
                        reasonColumn ? row[reasonColumn.name] || 'No reason provided' : 'No reason provided',
                        sinceColumn ? row[sinceColumn.name] || migratedAt : migratedAt
                    );
                }

                db.prepare('DROP TABLE afk_legacy').run();
            });
            migrateAfk();
        }
    }
});


const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_profiles_userId ON profiles(userId)',
    'CREATE INDEX IF NOT EXISTS idx_liked_userId ON liked(userId)',
    'CREATE INDEX IF NOT EXISTS idx_noprefix_userId_guildId ON noprefix(userId, guildId)',
    'CREATE INDEX IF NOT EXISTS idx_blacklist_userId ON blacklist(userId)',
    'CREATE INDEX IF NOT EXISTS idx_prefixes_guildId ON prefixes(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_ignorechannels_guildId ON ignorechannels(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_userpreferences_userId ON userpreferences(userId)',
    'CREATE INDEX IF NOT EXISTS idx_setup_guildId ON setup(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_twofourseven_guildId ON twofourseven(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_autorole_guildId ON autorole(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_voicerole_guildId ON voicerole(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_vcstatus_guildId ON vcstatus(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_invitetracking_guildId ON invitetracking(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_invite_logs_guildId ON invite_logs(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_invite_logs_userId ON invite_logs(userId)',
    'CREATE INDEX IF NOT EXISTS idx_giveaways_guildId ON giveaways(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_giveaways_ended ON giveaways(ended)',
    'CREATE INDEX IF NOT EXISTS idx_invites_guildId_userId ON invites(guildId, userId)',
    'CREATE INDEX IF NOT EXISTS idx_premium_guildId ON premium(guildId)',
    'CREATE INDEX IF NOT EXISTS idx_afk_missed_user ON afk_missed_pings(afkScopeId, afkUserId)'
];

indexes.forEach(index => {
    db.prepare(index).run();
});


const managers = {};

const CACHE_TTL_MS = 5000;
function createTtlCache(ttlMs = CACHE_TTL_MS) {
    const store = new Map();
    return {
        get: (key) => {
            const entry = store.get(key);
            if (!entry) return undefined;
            if (Date.now() > entry.exp) {
                store.delete(key);
                return undefined;
            }
            return entry.val;
        },
        set: (key, val) => {
            if (store.size > 5000) store.clear();
            store.set(key, { val, exp: Date.now() + ttlMs });
        },
        del: (key) => store.delete(key),
        clear: () => store.clear(),
    };
}

const createManager = (tableName, primaryKey = 'id', useCache = false) => {
    const cache = useCache ? createTtlCache() : null;
    const selectStmt = getStatement(`SELECT * FROM ${tableName} WHERE ${primaryKey} = ?`);
    const existsStmt = getStatement(`SELECT 1 FROM ${tableName} WHERE ${primaryKey} = ?`);
    const deleteStmt = getStatement(`DELETE FROM ${tableName} WHERE ${primaryKey} = ?`);
    const allStmt = getStatement(`SELECT * FROM ${tableName}`);

    return {
        get: (pkValue) => {
            if (cache) {
                const cached = cache.get(pkValue);
                if (cached !== undefined) return cached;
            }
            const row = selectStmt.get(pkValue) || null;
            if (cache) cache.set(pkValue, row);
            return row;
        },
        set: (pkValue, data) => {
            const updates = [];
            const params = [];
            for (const key in data) {
                if (key === primaryKey) continue;
                updates.push(`${key} = ?`);
                let val = data[key];
                if (typeof val === 'object' && val !== null) val = serialize(val);
                params.push(val);
            }

            const exists = existsStmt.get(pkValue);
            if (exists) {
                params.push(pkValue);
                getStatement(`UPDATE ${tableName} SET ${updates.join(', ')} WHERE ${primaryKey} = ?`).run(...params);
            } else {
                const keys = [primaryKey, ...Object.keys(data).filter(k => k !== primaryKey)];
                const vals = keys.map(k => {
                    let v = k === primaryKey ? pkValue : data[k];
                    if (typeof v === 'object' && v !== null) v = serialize(v);
                    return v;
                });
                getStatement(`INSERT INTO ${tableName} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
            }
            if (cache) cache.del(pkValue);
        },
        delete: (pkValue) => {
            deleteStmt.run(pkValue);
            if (cache) cache.del(pkValue);
        },
        getAll: () => {
            return allStmt.all();
        }
    };
};

managers.profiles = {
    get: (userId) => {
        const row = db.prepare('SELECT * FROM profiles WHERE userId = ?').get(userId);
        if (!row) return null;
        return {
            ...row,
            badges: deserialize(row.badges),
            friends: deserialize(row.friends),
            deniedCommands: deserialize(row.deniedCommands),
            allowedCommands: deserialize(row.allowedCommands)
        };
    },
    set: (userId, data) => {
        const updates = [];
        const params = [];
        for (const key in data) {
            if (key === 'userId') continue;
            updates.push(`${key} = ?`);
            let val = data[key];
            if (['badges', 'friends', 'deniedCommands', 'allowedCommands'].includes(key)) val = serialize(val);
            params.push(val);
        }

        const exists = db.prepare('SELECT 1 FROM profiles WHERE userId = ?').get(userId);
        if (exists) {
            params.push(userId);
            db.prepare(`UPDATE profiles SET ${updates.join(', ')} WHERE userId = ?`).run(...params);
        } else {
            const keys = ['userId', ...Object.keys(data).filter(k => k !== 'userId')];
            const vals = keys.map(k => {
                let v = k === 'userId' ? userId : data[k];
                if (['badges', 'friends', 'deniedCommands', 'allowedCommands'].includes(k)) v = serialize(v || []);
                return v;
            });
            db.prepare(`INSERT INTO profiles (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
        }
    }
};

managers.liked = {
    get: (userId) => {
        const row = db.prepare('SELECT * FROM liked WHERE userId = ?').get(userId);
        return row ? deserialize(row.songs) : [];
    },
    set: (userId, songs) => {
        db.prepare('INSERT OR REPLACE INTO liked (userId, songs) VALUES (?, ?)').run(userId, serialize(songs));
    }
};

const noprefixCache = createTtlCache();

managers.noprefix = {
    get: (userId, guildId = 'GLOBAL') => {
        const row = getStatement('SELECT * FROM noprefix WHERE userId = ? AND guildId = ?').get(userId, guildId);
        if (!row) return null;
        return { ...row, noprefix: !!row.noprefix };
    },
    set: (userId, guildId, status, expiresAt = null) => {
        getStatement('INSERT OR REPLACE INTO noprefix (userId, guildId, noprefix, expiresAt) VALUES (?, ?, ?, ?)').run(userId, guildId, status ? 1 : 0, expiresAt);
        noprefixCache.del(userId);
    },
    find: (filter = {}) => {
        let sql = 'SELECT * FROM noprefix';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (conditions.length > 0) sql += ' WHERE ' + conditions.join(' AND ');
        return db.prepare(sql).all(...params).map(row => ({ ...row, noprefix: !!row.noprefix }));
    },
    findOne: (filter = {}) => {
        let sql = 'SELECT * FROM noprefix';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (conditions.length > 0) sql += ' WHERE ' + conditions.join(' AND ');
        const row = db.prepare(sql).get(...params);
        if (!row) return null;
        return { ...row, noprefix: !!row.noprefix };
    },
    create: (data) => {
        const keys = Object.keys(data);
        const vals = keys.map(k => typeof data[k] === 'boolean' ? (data[k] ? 1 : 0) : (data[k] instanceof Date ? data[k].toISOString() : data[k]));
        db.prepare(`INSERT INTO noprefix (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
        if (data.userId) noprefixCache.del(data.userId);
    },
    updateOne: (filter, data) => {
        let sql = 'UPDATE noprefix SET ';
        const updates = [];
        const params = [];
        for (const key in data) {
            updates.push(`${key} = ?`);
            params.push(typeof data[key] === 'boolean' ? (data[key] ? 1 : 0) : (data[key] instanceof Date ? data[key].toISOString() : data[key]));
        }
        sql += updates.join(', ');
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (conditions.length > 0) sql += ' WHERE ' + conditions.join(' AND ');
        db.prepare(sql).run(...params);
        noprefixCache.clear();
    },
    deleteOne: (filter) => {
        let sql = 'DELETE FROM noprefix';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (conditions.length > 0) sql += ' WHERE ' + conditions.join(' AND ');
        db.prepare(sql).run(...params);
        noprefixCache.clear();
    },
    deleteMany: (filter) => {
        let sql = 'DELETE FROM noprefix';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (conditions.length > 0) sql += ' WHERE ' + conditions.join(' AND ');
        const res = db.prepare(sql).run(...params);
        noprefixCache.clear();
        return { deletedCount: res.changes };
    },
    findExpired: (now) => {
        return getStatement('SELECT * FROM noprefix WHERE expiresAt IS NOT NULL AND expiresAt < ?').all(now);
    },
    delete: (id) => {
        getStatement('DELETE FROM noprefix WHERE id = ?').run(id);
        noprefixCache.clear();
    },
    getGlobal: (userId) => {
        const cached = noprefixCache.get(userId);
        if (cached !== undefined) {
            if (cached && cached.expiresAt && new Date(cached.expiresAt) < new Date()) {
                getStatement('DELETE FROM noprefix WHERE id = ?').run(cached.id);
                noprefixCache.set(userId, null);
                return null;
            }
            return cached;
        }
        const row = getStatement('SELECT * FROM noprefix WHERE userId = ? AND guildId = ? AND noprefix = 1').get(userId, 'GLOBAL');
        if (!row) {
            noprefixCache.set(userId, null);
            return null;
        }
        if (row.expiresAt && new Date(row.expiresAt) < new Date()) {
            getStatement('DELETE FROM noprefix WHERE id = ?').run(row.id);
            noprefixCache.set(userId, null);
            return null;
        }
        const result = { ...row, noprefix: !!row.noprefix };
        noprefixCache.set(userId, result);
        return result;
    }
};

const ignoreChannelsCache = createTtlCache();

managers.blacklist = createManager('blacklist', 'userId', true);
managers.prefixes = createManager('prefixes', 'guildId', true);
managers.ignorechannels = {
    get: (guildId, channelId) => {
        const key = `${guildId}:${channelId}`;
        const cached = ignoreChannelsCache.get(key);
        if (cached !== undefined) return cached;
        const row = getStatement('SELECT 1 FROM ignorechannels WHERE guildId = ? AND channelId = ?').get(guildId, channelId) || null;
        ignoreChannelsCache.set(key, row);
        return row;
    },
    getForGuild: (guildId) => {
        return getStatement('SELECT * FROM ignorechannels WHERE guildId = ?').all(guildId);
    },
    add: (guildId, channelId) => {
        getStatement('INSERT OR IGNORE INTO ignorechannels (guildId, channelId) VALUES (?, ?)').run(guildId, channelId);
        ignoreChannelsCache.del(`${guildId}:${channelId}`);
    },
    remove: (guildId, channelId) => {
        getStatement('DELETE FROM ignorechannels WHERE guildId = ? AND channelId = ?').run(guildId, channelId);
        ignoreChannelsCache.del(`${guildId}:${channelId}`);
    },
    deleteForGuild: (guildId) => {
        getStatement('DELETE FROM ignorechannels WHERE guildId = ?').run(guildId);
        ignoreChannelsCache.clear();
    }
};
managers.userpreferences = createManager('userpreferences', 'userId', true);
managers.setup = createManager('setup', 'guildId');
managers.twofourseven = createManager('twofourseven', 'guildId');
managers.autorole = {
    get: (guildId) => {
        const row = db.prepare('SELECT * FROM autorole WHERE guildId = ?').get(guildId);
        if (!row) return null;
        return { ...row, roles: deserialize(row.roles) };
    },
    set: (guildId, roles) => {
        db.prepare('INSERT OR REPLACE INTO autorole (guildId, roles) VALUES (?, ?)').run(guildId, serialize(roles));
    },
    delete: (guildId) => {
        db.prepare('DELETE FROM autorole WHERE guildId = ?').run(guildId);
    }
};
managers.voicerole = createManager('voicerole', 'guildId');
managers.vcstatus = createManager('vcstatus', 'guildId');
managers.reboot = createManager('reboot', 'id');
managers.invitetracking = {
    get: (guildId) => {
        return db.prepare('SELECT * FROM invitetracking WHERE guildId = ?').get(guildId);
    },
    set: (guildId, data) => {
        const updates = [];
        const params = [];
        for (const key in data) {
            updates.push(`${key} = ?`);
            let val = data[key];
            if (typeof val === 'boolean') val = val ? 1 : 0;
            else if (typeof val === 'object' && val !== null) val = serialize(val);
            params.push(val);
        }
        params.push(guildId);
        const exists = db.prepare('SELECT 1 FROM invitetracking WHERE guildId = ?').get(guildId);
        if (exists) {
            db.prepare(`UPDATE invitetracking SET ${updates.join(', ')} WHERE guildId = ?`).run(...params);
        } else {
            const keys = ['guildId', ...Object.keys(data)];
            const vals = [guildId, ...Object.values(data).map(v => {
                if (typeof v === 'boolean') return v ? 1 : 0;
                if (typeof v === 'object' && v !== null) return serialize(v);
                return v;
            })];
            db.prepare(`INSERT INTO invitetracking (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
        }
    },
    delete: (guildId) => {
        db.prepare('DELETE FROM invitetracking WHERE guildId = ?').run(guildId);
    }
};

managers.invite_logs = {
    get: (guildId, userId) => {
        return db.prepare('SELECT * FROM invite_logs WHERE guildId = ? AND userId = ? ORDER BY joinedAt DESC LIMIT 1').get(guildId, userId);
    },
    find: (filter = {}) => {
        let sql = 'SELECT * FROM invite_logs';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            if (key === '$ne') continue;
            if (typeof filter[key] === 'object' && filter[key] !== null && filter[key].$ne !== undefined) {
                conditions.push(`${key} != ?`);
                params.push(filter[key].$ne === true ? 1 : (filter[key].$ne === false ? 0 : filter[key].$ne));
            } else {
                conditions.push(`${key} = ?`);
                params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
            }
        }
        if (conditions.length > 0) {
            sql += ' WHERE ' + conditions.join(' AND ');
        }
        return db.prepare(sql).all(...params);
    },
    create: (data) => {
        const keys = Object.keys(data);
        const vals = Object.values(data).map(v => (typeof v === 'boolean' ? (v ? 1 : 0) : v));
        db.prepare(`INSERT INTO invite_logs (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
    },
    count: (filter = {}) => {
        let sql = 'SELECT COUNT(*) as count FROM invite_logs';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (conditions.length > 0) {
            sql += ' WHERE ' + conditions.join(' AND ');
        }
        const res = db.prepare(sql).get(...params);
        return res ? res.count : 0;
    },
    deleteMany: (filter) => {
        let sql = 'DELETE FROM invite_logs';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (conditions.length > 0) {
            sql += ' WHERE ' + conditions.join(' AND ');
            db.prepare(sql).run(...params);
        }
    },
    updateMany: (filter = {}, data = {}) => {
        let sql = 'UPDATE invite_logs';
        const updates = [];
        const params = [];
        for (const key in data) {
            updates.push(`${key} = ?`);
            params.push(typeof data[key] === 'boolean' ? (data[key] ? 1 : 0) : data[key]);
        }
        sql += ' SET ' + updates.join(', ');
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (conditions.length > 0) {
            sql += ' WHERE ' + conditions.join(' AND ');
        }
        return db.prepare(sql).run(...params);
    },
    update: (guildId, userId, data) => {
        const updates = [];
        const params = [];
        for (const key in data) {
            updates.push(`${key} = ?`);
            params.push(typeof data[key] === 'boolean' ? (data[key] ? 1 : 0) : data[key]);
        }
        params.push(guildId, userId);
        db.prepare(`UPDATE invite_logs SET ${updates.join(', ')} WHERE guildId = ? AND userId = ?`).run(...params);
    }
};
managers.invites = {
    get: (guildId, userId) => {
        return db.prepare('SELECT * FROM invites WHERE guildId = ? AND userId = ?').get(guildId, userId);
    },
    set: (guildId, userId, data) => {
        const row = db.prepare('SELECT 1 FROM invites WHERE guildId = ? AND userId = ?').get(guildId, userId);
        if (row) {
            const updates = [];
            const params = [];
            for (const key in data) {
                updates.push(`${key} = ?`);
                let val = data[key];
                if (typeof val === 'boolean') val = val ? 1 : 0;
                else if (typeof val === 'object' && val !== null) val = serialize(val);
                params.push(val);
            }
            params.push(guildId, userId);
            db.prepare(`UPDATE invites SET ${updates.join(', ')} WHERE guildId = ? AND userId = ?`).run(...params);
        } else {
            const keys = ['guildId', 'userId', ...Object.keys(data)];
            const vals = [guildId, userId, ...Object.values(data).map(v => {
                if (typeof v === 'boolean') return v ? 1 : 0;
                if (typeof v === 'object' && v !== null) return serialize(v);
                return v;
            })];
            db.prepare(`INSERT INTO invites (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
        }
    }
};
managers.giveaways = {
    get: (messageId) => {
        const row = db.prepare('SELECT * FROM giveaways WHERE messageId = ?').get(messageId);
        if (!row) return null;
        return { ...row, participants: deserialize(row.participants) };
    },
    set: (messageId, data) => {
        const updates = [];
        const params = [];
        for (const key in data) {
            if (key === 'messageId') continue;
            updates.push(`${key} = ?`);
            let val = data[key];
            if (typeof val === 'boolean') val = val ? 1 : 0;
            else if (typeof val === 'object' && val !== null) val = serialize(val);
            params.push(val);
        }

        const exists = db.prepare('SELECT 1 FROM giveaways WHERE messageId = ?').get(messageId);
        if (exists) {
            params.push(messageId);
            db.prepare(`UPDATE giveaways SET ${updates.join(', ')} WHERE messageId = ?`).run(...params);
        } else {
            const keys = ['messageId', ...Object.keys(data).filter(k => k !== 'messageId')];
            const vals = keys.map(k => {
                let v = k === 'messageId' ? messageId : data[k];
                if (typeof v === 'boolean') v = v ? 1 : 0;
                else if (typeof v === 'object' && v !== null) v = serialize(v || (k === 'participants' ? [] : {}));
                return v;
            });
            db.prepare(`INSERT INTO giveaways (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
        }
    },
    getAll: () => {
        return db.prepare('SELECT * FROM giveaways').all().map(row => ({ ...row, participants: deserialize(row.participants) }));
    },
    delete: (messageId) => {
        db.prepare('DELETE FROM giveaways WHERE messageId = ?').run(messageId);
    },
    find: (filter = {}, complex = null) => {
        let sql = 'SELECT * FROM giveaways';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (complex) {
            conditions.push(complex.condition);
            if (complex.params) params.push(...complex.params);
        }
        if (conditions.length > 0) sql += ' WHERE ' + conditions.join(' AND ');
        return db.prepare(sql).all(...params).map(row => ({ ...row, participants: deserialize(row.participants) }));
    },
    deleteMany: (filter = {}, complex = null) => {
        let sql = 'DELETE FROM giveaways';
        const params = [];
        const conditions = [];
        for (const key in filter) {
            conditions.push(`${key} = ?`);
            params.push(typeof filter[key] === 'boolean' ? (filter[key] ? 1 : 0) : filter[key]);
        }
        if (complex) {
            conditions.push(complex.condition);
            if (complex.params) params.push(...complex.params);
        }
        if (conditions.length > 0) {
            sql += ' WHERE ' + conditions.join(' AND ');
            return db.prepare(sql).run(...params);
        }
        return { changes: 0 };
    },
    getActiveForChannel: (channelId) => {
        return db.prepare('SELECT * FROM giveaways WHERE channelId = ? AND ended = 0').all(channelId).map(row => ({ ...row, participants: deserialize(row.participants) }));
    },
    getEndedForChannel: (channelId) => {
        return db.prepare('SELECT * FROM giveaways WHERE channelId = ? AND ended = 1').all(channelId).map(row => ({ ...row, participants: deserialize(row.participants) }));
    }
};

managers.rankPermissions = {
    get: (rank) => {
        const row = db.prepare('SELECT * FROM rankPermissions WHERE rank = ?').get(rank);
        if (!row) return { rank, allowedCommands: [], deniedCommands: [] };
        return {
            ...row,
            allowedCommands: deserialize(row.allowedCommands),
            deniedCommands: deserialize(row.deniedCommands)
        };
    },
    set: (rank, data) => {
        const updates = [];
        const params = [];
        for (const key in data) {
            if (key === 'rank') continue;
            updates.push(`${key} = ?`);
            let val = data[key];
            if (['allowedCommands', 'deniedCommands'].includes(key)) val = serialize(val);
            params.push(val);
        }

        const exists = db.prepare('SELECT 1 FROM rankPermissions WHERE rank = ?').get(rank);
        if (exists) {
            params.push(rank);
            db.prepare(`UPDATE rankPermissions SET ${updates.join(', ')} WHERE rank = ?`).run(...params);
        } else {
            const keys = ['rank', ...Object.keys(data).filter(k => k !== 'rank')];
            const vals = keys.map(k => {
                let v = k === 'rank' ? rank : data[k];
                if (['allowedCommands', 'deniedCommands'].includes(k)) v = serialize(v || []);
                return v;
            });
            db.prepare(`INSERT INTO rankPermissions (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
        }
    },
    deleteMany: (sql = 'DELETE FROM rankPermissions', params = []) => {
        db.prepare(sql).run(...params);
    }
};



const afkCache = createTtlCache();

managers.afk = {
    get: (guildId, userId) => {
        const key = `${guildId}:${userId}`;
        const cached = afkCache.get(key);
        if (cached !== undefined) return cached;
        const row = getStatement('SELECT * FROM afk WHERE guildId = ? AND userId = ?').get(guildId, userId)
            || getStatement("SELECT * FROM afk WHERE guildId = 'GLOBAL' AND userId = ?").get(userId)
            || null;
        afkCache.set(key, row);
        return row;
    },
    set: (guildId, userId, reason = 'No reason provided', since = Date.now()) => {
        db.transaction(() => {
            getStatement("DELETE FROM afk WHERE guildId = 'GLOBAL' AND userId = ?").run(userId);
            getStatement('DELETE FROM afk_missed_pings WHERE afkUserId = ?').run(userId);
            getStatement('INSERT OR REPLACE INTO afk (guildId, userId, reason, since) VALUES (?, ?, ?, ?)').run(guildId, userId, reason, since);
        })();
        afkCache.clear();
    },
    delete: (guildId, userId) => {
        const res = getStatement("DELETE FROM afk WHERE userId = ? AND guildId IN (?, 'GLOBAL')").run(userId, guildId);
        afkCache.clear();
        return res;
    },
    addMissedPing: (afkScopeId, afkUserId, mentionerId, guildId, channelId) => {
        db.prepare(`
            INSERT INTO afk_missed_pings
                (afkScopeId, afkUserId, mentionerId, guildId, channelId, count, lastAt)
            VALUES (?, ?, ?, ?, ?, 1, ?)
            ON CONFLICT(afkScopeId, afkUserId, mentionerId)
            DO UPDATE SET count = count + 1, guildId = excluded.guildId,
                channelId = excluded.channelId, lastAt = excluded.lastAt
        `).run(afkScopeId, afkUserId, mentionerId, guildId, channelId, Date.now());
    },
    getMissedPings: (afkScopeId, afkUserId) => {
        return db.prepare(`
            SELECT mentionerId, guildId, channelId, count, lastAt
            FROM afk_missed_pings
            WHERE afkScopeId = ? AND afkUserId = ?
            ORDER BY count DESC, lastAt DESC
        `).all(afkScopeId, afkUserId);
    },
    clearMissedPings: (afkScopeId, afkUserId) => {
        return db.prepare('DELETE FROM afk_missed_pings WHERE afkScopeId = ? AND afkUserId = ?')
            .run(afkScopeId, afkUserId);
    }
};

managers.roleAliases = {
    get: (guildId, alias) => db.prepare('SELECT roleId FROM roleAliases WHERE guildId = ? AND alias = ?').get(guildId, alias)?.roleId || null,
    getForGuild: (guildId) => db.prepare('SELECT alias, roleId FROM roleAliases WHERE guildId = ? ORDER BY alias COLLATE NOCASE').all(guildId),
    getByRole: (guildId, roleId) => db.prepare('SELECT alias FROM roleAliases WHERE guildId = ? AND roleId = ?').get(guildId, roleId)?.alias || null,
    set: (guildId, alias, roleId) => db.prepare('INSERT OR REPLACE INTO roleAliases (guildId, alias, roleId) VALUES (?, ?, ?)').run(guildId, alias, roleId),
    delete: (guildId, alias) => db.prepare('DELETE FROM roleAliases WHERE guildId = ? AND alias = ?').run(guildId, alias),
    getRequiredRole: (guildId) => db.prepare('SELECT reqRoleId FROM roleAliasSettings WHERE guildId = ?').get(guildId)?.reqRoleId || null,
    setRequiredRole: (guildId, roleId) => db.prepare('INSERT OR REPLACE INTO roleAliasSettings (guildId, reqRoleId) VALUES (?, ?)').run(guildId, roleId)
};

managers.automod = {
    get: (guildId) => {
        const row = db.prepare('SELECT * FROM automod WHERE guildId = ?').get(guildId);
        if (!row) return null;
        return {
            ...row,
            antiLink: !!row.antiLink,
            antiInvite: !!row.antiInvite,
            antiSpam: !!row.antiSpam,
            antiMention: !!row.antiMention,
            antiCaps: !!row.antiCaps,
            antiEmoji: !!row.antiEmoji,
            antiNsfw: !!row.antiNsfw,
            whitelistRoles: deserialize(row.whitelistRoles),
            whitelistChannels: deserialize(row.whitelistChannels),
            whitelistUsers: deserialize(row.whitelistUsers),
            punishments: deserialize(row.punishments, {}),
            heatSettings: deserialize(row.heatSettings, {})
        };
    },
    set: (guildId, data) => {
        const updates = [];
        const params = [];
        for (const key in data) {
            if (key === 'guildId') continue;
            updates.push(`${key} = ?`);
            let val = data[key];
            if (['whitelistRoles', 'whitelistChannels', 'whitelistUsers', 'punishments', 'heatSettings'].includes(key)) val = serialize(val);
            if (typeof val === 'boolean') val = val ? 1 : 0;
            params.push(val);
        }

        const exists = db.prepare('SELECT 1 FROM automod WHERE guildId = ?').get(guildId);
        if (exists) {
            params.push(guildId);
            db.prepare(`UPDATE automod SET ${updates.join(', ')} WHERE guildId = ?`).run(...params);
        } else {
            const keys = ['guildId', ...Object.keys(data).filter(k => k !== 'guildId')];
            const vals = keys.map(k => {
                let v = k === 'guildId' ? guildId : data[k];
                if (['whitelistRoles', 'whitelistChannels', 'whitelistUsers', 'punishments', 'heatSettings'].includes(k)) v = serialize(v || (k === 'punishments' || k === 'heatSettings' ? {} : []));
                if (typeof v === 'boolean') v = v ? 1 : 0;
                return v;
            });
            db.prepare(`INSERT INTO automod (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...vals);
        }
    }
};

managers.premium = {
    get: (guildId) => {
        const row = db.prepare('SELECT * FROM premium WHERE guildId = ?').get(guildId);
        if (!row) return null;
        if (row.expiresAt && new Date(row.expiresAt) <= new Date()) {
            db.prepare('DELETE FROM premium WHERE guildId = ?').run(guildId);
            return null;
        }
        return { ...row, isPermanent: !row.expiresAt };
    },
    isActive: (guildId) => {
        return Boolean(managers.premium.get(guildId));
    },
    set: (guildId, addedBy = null, expiresAt = null) => {
        const addedAt = new Date().toISOString();
        const expiryIso = expiresAt instanceof Date ? expiresAt.toISOString() : (expiresAt || null);
        db.prepare('INSERT OR REPLACE INTO premium (guildId, addedBy, addedAt, expiresAt) VALUES (?, ?, ?, ?)')
            .run(guildId, addedBy, addedAt, expiryIso);
    },
    delete: (guildId) => {
        return db.prepare('DELETE FROM premium WHERE guildId = ?').run(guildId);
    },
    clear: () => {
        return db.prepare('DELETE FROM premium').run();
    },
    findExpired: (now = new Date().toISOString()) => {
        return db.prepare('SELECT * FROM premium WHERE expiresAt IS NOT NULL AND expiresAt <= ?').all(now);
    },
    getAll: () => {
        const now = new Date().toISOString();
        db.prepare('DELETE FROM premium WHERE expiresAt IS NOT NULL AND expiresAt <= ?').run(now);
        return db.prepare('SELECT * FROM premium ORDER BY addedAt DESC').all().map(row => ({
            ...row,
            isPermanent: !row.expiresAt
        }));
    }
};

const Database = { db, ...managers };

module.exports = Database;
