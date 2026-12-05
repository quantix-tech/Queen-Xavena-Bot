import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SUPREME_OWNER_PHONE, SUPREME_OWNER_LID } from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '..', 'database', 'economy.json');

// ─── SUPREME OWNER CHECK (sync) ───
export function isSupremeId(id) {
    const clean = String(id || '').replace(/[^0-9]/g, '');
    return clean === SUPREME_OWNER_PHONE || clean === SUPREME_OWNER_LID;
}

// ─── LOAD / SAVE ───
function loadDB() {
    try {
        if (!fs.existsSync(DB_PATH)) {
            fs.writeFileSync(DB_PATH, JSON.stringify({ users: {} }, null, 2));
            return { users: {} };
        }
        return JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
    } catch {
        return { users: {} };
    }
}

function saveDB(data) {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

// ─── DEFAULT USER ───
const DEFAULT_USER = () => ({
    wallet: 200,
    bank: 0,
    wins: 0,
    losses: 0,
    afk: false,
    dailyClaimed: 0,
    workLastUsed: 0,
    crimeLastUsed: 0,
    begLastUsed: 0,
    gambleLastUsed: 0,
    slotsLastUsed: 0,
    huntLastUsed: 0,
    travelLastUsed: 0,
    restLastUsed: 0,
    stamina: 100,
    entertainment: 100,
    taskCooldowns: {},
    conditions: {},
    inventory: {},
    portfolio: {},
    marriedTo: null
});

// ─── USER HELPERS ───
export function getUser(jid) {
    const id = String(jid).split('@')[0].split(':')[0];
    const db = loadDB();

    if (!db.users[id]) {
        db.users[id] = DEFAULT_USER();
        saveDB(db);
    }

    // Backfill missing fields
    let changed = false;
    const defaults = DEFAULT_USER();
    for (const key of Object.keys(defaults)) {
        if (!(key in db.users[id])) {
            db.users[id][key] = defaults[key];
            changed = true;
        }
    }
    if (changed) saveDB(db);

    return db.users[id];
}

export function saveUser(jid, data) {
    const id = String(jid).split('@')[0].split(':')[0];
    const db = loadDB();
    db.users[id] = data;
    saveDB(db);
}

export function getAllUsers() {
    return loadDB().users;
}

// ─── TRANSACTION HELPERS ───
export function addCoins(jid, amount, toBank = false) {
    const id = String(jid).split('@')[0].split(':')[0];
    if (isSupremeId(id)) {
        return { ...getUser(id), wallet: Infinity, bank: Infinity };
    }

    const user = getUser(id);
    if (toBank) user.bank += amount;
    else user.wallet += amount;
    saveUser(id, user);
    return user;
}

export function removeCoins(jid, amount, fromBank = false) {
    const id = String(jid).split('@')[0].split(':')[0];
    if (isSupremeId(id)) return true;

    const user = getUser(id);
    if (fromBank) {
        if (user.bank < amount) return false;
        user.bank -= amount;
    } else {
        if (user.wallet < amount) return false;
        user.wallet -= amount;
    }
    saveUser(id, user);
    return true;
}

// ─── DISPLAY HELPERS ───
export function getWalletDisplay(user, senderId) {
    if (isSupremeId(senderId)) return '∞';
    return (user.wallet || 0).toLocaleString();
}

export function getBankDisplay(user, senderId) {
    if (isSupremeId(senderId)) return '∞';
    return (user.bank || 0).toLocaleString();
}

export function getNetWorthDisplay(user, senderId) {
    if (isSupremeId(senderId)) return '∞';
    return ((user.wallet || 0) + (user.bank || 0)).toLocaleString();
}

// ─── ITEM HELPERS ───
export function addItem(jid, itemId) {
    const id = String(jid).split('@')[0].split(':')[0];
    const user = getUser(id);
    if (!user.inventory[itemId]) user.inventory[itemId] = 0;
    user.inventory[itemId]++;
    saveUser(id, user);
}

export function removeItem(jid, itemId) {
    const id = String(jid).split('@')[0].split(':')[0];
    const user = getUser(id);
    if (!user.inventory[itemId] || user.inventory[itemId] <= 0) return false;
    user.inventory[itemId]--;
    if (user.inventory[itemId] === 0) delete user.inventory[itemId];
    saveUser(id, user);
    return true;
}