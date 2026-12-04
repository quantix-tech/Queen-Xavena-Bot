import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, '..', 'database', 'economy.json');

// ─── LOAD / SAVE ───
function loadDB() {
    try {
        if (!fs.existsSync(DB_PATH)) {
            fs.writeFileSync(DB_PATH, JSON.stringify({ users: {} }));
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

// ─── USER HELPERS ───
export function getUser(jid) {
    const id = String(jid).split('@')[0].split(':')[0];
    const db = loadDB();
    if (!db.users[id]) {
        db.users[id] = {
            wallet: 200,
            bank: 0,
            wins: 0,
            losses: 0,
            afk: false,
            dailyClaimed: 0,
            workLastUsed: 0,
            stamina: 100,
            entertainment: 100,
            taskCooldowns: {},
            conditions: {},
            inventory: {}
        };
        saveDB(db);
    }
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
    const user = getUser(jid);
    if (toBank) user.bank += amount;
    else user.wallet += amount;
    saveUser(jid, user);
    return user;
}

export function removeCoins(jid, amount, fromBank = false) {
    const user = getUser(jid);
    if (fromBank) {
        if (user.bank < amount) return false;
        user.bank -= amount;
    } else {
        if (user.wallet < amount) return false;
        user.wallet -= amount;
    }
    saveUser(jid, user);
    return true;
}

// ─── ITEM HELPERS ───
export function addItem(jid, itemId) {
    const user = getUser(jid);
    if (!user.inventory[itemId]) user.inventory[itemId] = 0;
    user.inventory[itemId]++;
    saveUser(jid, user);
}

export function removeItem(jid, itemId) {
    const user = getUser(jid);
    if (!user.inventory[itemId] || user.inventory[itemId] <= 0) return false;
    user.inventory[itemId]--;
    if (user.inventory[itemId] === 0) delete user.inventory[itemId];
    saveUser(jid, user);
    return true;
}