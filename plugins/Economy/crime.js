import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, addCoins, removeCoins, isSupremeId } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

const COOLDOWN = 2 * 60 * 60 * 1000; // 2 hours

export default {
    command: 'crime',
    description: 'Commit a crime for high rewards (risky)',
    category: 'Economy',
    ownerOnly: false,
    usage: 'crime',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const isSupreme = isSupremeId(senderId);
        const user = getUser(senderId);
        const now = Date.now();

        if (now - user.crimeLastUsed < COOLDOWN) {
            const timeLeft = COOLDOWN - (now - user.crimeLastUsed);
            const hours = Math.floor(timeLeft / 3600000);
            const mins = Math.floor((timeLeft % 3600000) / 60000);
            return ctx.reply(`🚔 *Lay low!*\n\nYou need to hide for *${hours}h ${mins}m* before your next crime.`);
        }

        const crimeMsg = await sock.sendMessage(jid, {
            text: `🕵️ *PLANNING CRIME...*\n\n🌃 Scouting the target...`
        }, { quoted: m });

        await ctx.react('🕵️');

        const stages = [
            '🌃 Scouting the target...',
            '🥷 Masking up...',
            '🔓 Bypassing security...',
            '💰 Grabbing the loot...',
            '🏃 Escaping the scene...'
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 800 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `🕵️ *CRIME IN PROGRESS...*\n\n${stages[i]}`, edit: crimeMsg.key });
            } catch (e) {}
        }

        const gotCaught = Math.random() < 0.30;

        if (gotCaught) {
            const fine = isSupreme ? 0 : Math.floor(user.wallet * 0.15);
            if (!isSupreme && fine > 0) removeCoins(senderId, fine);

            const updated = getUser(senderId);
            updated.crimeLastUsed = now;
            saveUser(senderId, updated);

            await sock.sendMessage(jid, {
                text: `🚔 *BUSTED!*\n\nThe cops caught you! You paid a fine of *${fine.toLocaleString()} coins* to avoid jail.\n\n_Cooldown: 2 hours._`,
                edit: crimeMsg.key
            });

            return ctx.react('❌');
        }

        const payout = Math.floor(Math.random() * 400) + 200;
        if (!isSupreme) addCoins(senderId, payout);

        const updated = getUser(senderId);
        updated.crimeLastUsed = now;
        updated.wins += 1;
        saveUser(senderId, updated);

        await sock.sendMessage(jid, {
            text: `💰 *CRIME SUCCESSFUL!*\n\nYou pulled off the job and got away with *${payout.toLocaleString()} coins*!\n\n_Cooldown: 2 hours._`,
            edit: crimeMsg.key
        });

        await ctx.react('✅');
    }
};