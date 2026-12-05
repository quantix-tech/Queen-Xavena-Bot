import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, saveUser } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'daily',
    description: 'Claim your daily coin reward',
    category: 'Economy',
    ownerOnly: false,
    usage: 'daily',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = extractRawId(senderJid); // 👈 Consistent with buy/sell/profile

        const user = getUser(senderId);
        const now = Date.now();
        
        const COOLDOWN = 24 * 60 * 60 * 1000;
        const REWARD = 500;

        if (now - user.dailyClaimed < COOLDOWN) {
            const timeLeft = COOLDOWN - (now - user.dailyClaimed);
            const hours = Math.floor(timeLeft / (1000 * 60 * 60));
            const mins = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
            return ctx.reply(`⏳ *Already Claimed!*\n\nYou can claim your daily reward again in *${hours}h ${mins}m*.`);
        }

        // 1. Add coins (this saves the wallet)
        addCoins(senderId, REWARD);

        // 2. Fetch the user again to get the updated wallet
        const updatedUser = getUser(senderId);
        updatedUser.dailyClaimed = now;
        saveUser(senderId, updatedUser); // Now saves with the correct wallet + timestamp

        return ctx.reply(`🎁 *Daily Reward Claimed!*\n\n💰 You received *${REWARD} coins*.\n\n_Come back tomorrow for more!_`);
    }
};