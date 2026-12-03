import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, addCoins, removeCoins } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'crime',
    aliases: [],
    description: 'Commit a crime for high rewards, but risky',
    category: 'Economy',
    ownerOnly: false,
    usage: 'crime',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const isSupreme = await isSupremeOwner(m, sock);
        const now = Date.now();
        
        const COOLDOWN = 2 * 60 * 60 * 1000; // 2 hours

        if (now - user.workLastUsed < COOLDOWN) { // Using same cooldown as work
            const timeLeft = COOLDOWN - (now - user.workLastUsed);
            const hours = Math.floor(timeLeft / (1000 * 60 * 60));
            const mins = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
            return ctx.reply(`🚔 *Lay low!*\n\nYou need to hide out for *${hours}h ${mins}m* before you can commit another crime.`);
        }

        await ctx.react('🕵️');

        // 30% chance of getting caught
        const gotCaught = Math.random() < 0.30;

        if (gotCaught) {
            const fine = isSupreme ? 0 : Math.floor(user.wallet * 0.15);
            if (!isSupreme && fine > 0) removeCoins(senderId, fine);
            
            user.workLastUsed = now;
            saveUser(senderId, user);

            return ctx.reply(`🚔 *BUSTED!*\n\nThe police caught you! You had to pay a fine of *${fine.toLocaleString()} coins* to avoid jail.`);
        }

        const payout = Math.floor(Math.random() * (600 - 200 + 1)) + 200;
        if (!isSupreme) addCoins(senderId, payout);
        
        user.workLastUsed = now;
        saveUser(senderId, user);

        return ctx.reply(`💰 *Crime Successful!*\n\nYou pulled off a heist and got away with *${payout.toLocaleString()} coins*!`);
    }
};