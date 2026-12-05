import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, saveUser } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

const DAILY_COOLDOWN = 24 * 60 * 60 * 1000; // 24 hours
const DAILY_REWARD = 500;

export default {
    command: 'daily',
    description: 'Claim your daily coin reward',
    category: 'Economy',
    ownerOnly: false,
    usage: 'daily',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const now = Date.now();

        const lastClaim = user.dailyClaimed || 0;
        if (now - lastClaim < DAILY_COOLDOWN) {
            const timeLeft = DAILY_COOLDOWN - (now - lastClaim);
            const hours = Math.floor(timeLeft / 3600000);
            const mins = Math.floor((timeLeft % 3600000) / 60000);
            return ctx.reply(`⏳ *Already Claimed!*\n\nCome back in *${hours}h ${mins}m*.`);
        }

        // Add coins first (saves wallet)
        addCoins(senderId, DAILY_REWARD);

        // Re-fetch and update timestamp
        const updated = getUser(senderId);
        updated.dailyClaimed = now;
        saveUser(senderId, updated);

        return ctx.reply(`🎁 *Daily Reward Claimed!*\n\n💰 You received *${DAILY_REWARD.toLocaleString()} coins*.\n\n_Come back tomorrow!_`);
    }
};