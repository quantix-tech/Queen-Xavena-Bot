import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser } from '../../lib/economy.js';
import { getItem } from '../../lib/shopItems.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'rest',
    aliases: ['sleep', 'relax'],
    description: 'Restore your stamina and entertainment',
    category: 'Economy',
    ownerOnly: false,
    usage: 'rest',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const inv = user.inventory || {};

        let staminaGain = 15;
        let entertainmentGain = 10;

        // Bed bonus
        if (inv['bed'] && inv['bed'] > 0) {
            staminaGain += 20 * inv['bed'];
        }

        // Entertainment bonus
        if (inv['ps5'] && inv['ps5'] > 0) {
            entertainmentGain += 30 * inv['ps5'];
        } else if (inv['tv'] && inv['tv'] > 0) {
            entertainmentGain += 20 * inv['tv'];
        } else if (inv['sofa'] && inv['sofa'] > 0) {
            entertainmentGain += 10 * inv['sofa'];
        }

        user.stamina = Math.min(100, user.stamina + staminaGain);
        user.entertainment = Math.min(100, user.entertainment + entertainmentGain);
        saveUser(senderId, user);

        return ctx.reply(
            `😴 *Rest Complete!*\n\n` +
            `⚡ *Stamina:* ${user.stamina}/100 (+${staminaGain})\n` +
            `🎮 *Entertainment:* ${user.entertainment}/100 (+${entertainmentGain})`
        );
    }
};