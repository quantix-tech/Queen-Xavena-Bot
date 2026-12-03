import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'daily',
    description: 'Claim your daily coin reward',
    category: 'Economy',
    ownerOnly: false,
    usage: 'daily',

    async execute(sock, m, args, ctx) {
        const rawId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(rawId);
        const now = Date.now();
        
        const COOLDOWN = 24 * 60 * 60 * 1000; // 24 hours in ms
        const REWARD = 500;

        // Check if they already claimed
        if (now - user.dailyClaimed < COOLDOWN) {
            const timeLeft = COOLDOWN - (now - user.dailyClaimed);
            const hours = Math.floor(timeLeft / (1000 * 60 * 60));
            const mins = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
            
            return ctx.reply(`⏳ *Already Claimed!*\n\nYou can claim your daily reward again in *${hours}h ${mins}m*.`);
        }

        // Add coins and update timestamp
        addCoins(rawId, REWARD);
        user.dailyClaimed = now;
        // Save the user object
        const { saveUser } = await import('../../lib/economy.js');
        saveUser(rawId, user);

        return ctx.reply(`🎁 *Daily Reward Claimed!*\n\n💰 You received *${REWARD} coins*.\n\n_Come back tomorrow for more!_`);
    }
};