import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, saveUser } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'work',
    aliases: ['job'],
    description: 'Work to earn coins',
    category: 'Economy',
    ownerOnly: false,
    usage: 'work',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const now = Date.now();
        
        const COOLDOWN = 60 * 60 * 1000;
        
        if (now - user.workLastUsed < COOLDOWN) {
            const timeLeft = COOLDOWN - (now - user.workLastUsed);
            const mins = Math.floor(timeLeft / 60000);
            const secs = Math.floor((timeLeft % 60000) / 1000);
            return ctx.reply(`😮‍💨 *You're tired!*\n\nYou can work again in *${mins}m ${secs}s*.`);
        }

        const baseEarn = Math.floor(Math.random() * 150) + 50;
        let totalEarn = baseEarn;
        let bonusText = '';

        if (user.inventory['laptop'] && user.inventory['laptop'] > 0) {
            const bonus = Math.floor(baseEarn * 0.30);
            totalEarn += bonus;
            bonusText = `\n💻 *Laptop Bonus:* +${bonus} coins`;
        }

        // 1. Add coins
        addCoins(senderId, totalEarn);
        
        // 2. Re-fetch to preserve wallet change
        const updated = getUser(senderId);
        updated.workLastUsed = now;
        saveUser(senderId, updated);

        return ctx.reply(`💼 *Work Complete!*\n\n💰 *Base Pay:* ${baseEarn} coins${bonusText}\n\n*Total Earned:* *${totalEarn} coins*`);
    }
};