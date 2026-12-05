import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, addCoins, removeCoins } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'crime',
    description: 'Commit a crime for high rewards, but risky',
    category: 'Economy',
    ownerOnly: false,
    usage: 'crime',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);
        const now = Date.now();
        
        const COOLDOWN = 2 * 60 * 60 * 1000;

        if (now - user.workLastUsed < COOLDOWN) {
            const timeLeft = COOLDOWN - (now - user.workLastUsed);
            const hours = Math.floor(timeLeft / 3600000);
            const mins = Math.floor((timeLeft % 3600000) / 60000);
            return ctx.reply(`🚔 *Lay low!*\n\nYou need to hide out for *${hours}h ${mins}m* before another crime.`);
        }

        await ctx.react('🕵️');

        const gotCaught = Math.random() < 0.30;

        if (gotCaught) {
            const fine = isSupreme ? 0 : Math.floor(user.wallet * 0.15);
            if (!isSupreme && fine > 0) removeCoins(senderId, fine);
            
            // Re-fetch before saving
            const updated = getUser(senderId);
            updated.workLastUsed = now;
            saveUser(senderId, updated);

            return ctx.reply(`🚔 *BUSTED!*\n\nThe police caught you! You paid a fine of *${fine.toLocaleString()} coins*.`);
        }

        const payout = Math.floor(Math.random() * 400) + 200;
        if (!isSupreme) addCoins(senderId, payout);
        
        // Re-fetch before saving
        const updated = getUser(senderId);
        updated.workLastUsed = now;
        saveUser(senderId, updated);

        return ctx.reply(`💰 *Crime Successful!*\n\nYou got away with *${payout.toLocaleString()} coins*!`);
    }
};