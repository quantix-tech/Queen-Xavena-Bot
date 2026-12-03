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
        const rawId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(rawId);
        const now = Date.now();
        
        const COOLDOWN = 60 * 60 * 1000; // 1 hour in ms
        
        // Check cooldown
        if (now - user.workLastUsed < COOLDOWN) {
            const timeLeft = COOLDOWN - (now - user.workLastUsed);
            const mins = Math.floor(timeLeft / (1000 * 60));
            const secs = Math.floor((timeLeft % (1000 * 60)) / 1000);
            
            return ctx.reply(`😮‍💨 *You're tired!*\n\nYou can work again in *${mins}m ${secs}s*.`);
        }

        // Calculate base earnings
        const baseEarn = Math.floor(Math.random() * (200 - 50 + 1)) + 50;
        let totalEarn = baseEarn;
        let bonusText = '';

        // Check for Laptop (Passive item: +30% work income)
        if (user.inventory['laptop'] && user.inventory['laptop'] > 0) {
            const bonus = Math.floor(baseEarn * 0.30);
            totalEarn += bonus;
            bonusText = `\n💻 *Laptop Bonus:* +${bonus} coins`;
        }

        // Add coins and update time
        addCoins(rawId, totalEarn);
        user.workLastUsed = now;
        saveUser(rawId, user);

        return ctx.reply(`💼 *Work Complete!*\n\n💰 *Base Pay:* ${baseEarn} coins${bonusText}\n\n*Total Earned:* *${totalEarn} coins*`);
    }
};