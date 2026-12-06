import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'rest',
    aliases: ['sleep', 'relax'],
    description: 'Restore stamina and entertainment',
    category: 'Economy',
    ownerOnly: false,
    usage: 'rest',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const inv = user.inventory || {};

        let staminaGain = 15;
        let entertainmentGain = 10;

        if (inv['bed'] && inv['bed'] > 0) staminaGain += 20 * inv['bed'];
        if (inv['ps5'] && inv['ps5'] > 0) entertainmentGain += 30 * inv['ps5'];
        else if (inv['tv'] && inv['tv'] > 0) entertainmentGain += 20 * inv['tv'];
        else if (inv['sofa'] && inv['sofa'] > 0) entertainmentGain += 10 * inv['sofa'];

        const restMsg = await sock.sendMessage(jid, {
            text: `😴 *RESTING...*\n\n🛏️ Lying down...`
        }, { quoted: m });

        await ctx.react('😴');

        const stages = [
            '🛏️ Lying down...',
            '😌 Closing eyes...',
            '💤 Sleeping deeply...',
            '🌅 Waking up refreshed...',
            '✅ Fully rested!'
        ];

        for (let i = 0; i < stages.length; i++) {
            await new Promise(r => setTimeout(r, 800 + i * 100));
            try {
                await sock.sendMessage(jid, { text: `😴 *RESTING...*\n\n${stages[i]}`, edit: restMsg.key });
            } catch (e) {}
        }

        user.stamina = Math.min(100, user.stamina + staminaGain);
        user.entertainment = Math.min(100, user.entertainment + entertainmentGain);
        saveUser(senderId, user);

        await sock.sendMessage(jid, {
            text: `😴 *REST COMPLETE!*\n\n⚡ *Stamina:* ${user.stamina}/100 (+${staminaGain})\n🎮 *Entertainment:* ${user.entertainment}/100 (+${entertainmentGain})`,
            edit: restMsg.key
        });

        await ctx.react('✅');
    }
};