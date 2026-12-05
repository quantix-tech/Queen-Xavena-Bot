import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, addCoins } from '../../lib/economy.js';
import { extractRawId } from '../../lib/utils.js';

const begCooldowns = new Map();

export default {
    command: 'beg',
    description: 'Beg for spare change',
    category: 'Economy',
    ownerOnly: false,
    usage: 'beg',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const now = Date.now();
        
        const COOLDOWN = 5 * 60 * 1000;
        const lastBeg = begCooldowns.get(senderId) || 0;

        if (now - lastBeg < COOLDOWN) {
            const timeLeft = COOLDOWN - (now - lastBeg);
            const mins = Math.floor(timeLeft / 60000);
            const secs = Math.floor((timeLeft % 60000) / 1000);
            return ctx.reply(`🙏 *Please wait...*\n\nTry again in *${mins}m ${secs}s*.`);
        }

        const amount = Math.floor(Math.random() * 40) + 10;
        
        // 1. Add coins (saves DB)
        addCoins(senderId, amount);
        
        // 2. Track cooldown in memory (no DB save needed)
        begCooldowns.set(senderId, now);

        const responses = [
            "A kind stranger gave you some coins.",
            "You found a coin on the floor.",
            "Someone took pity on you.",
            "You begged at the market and got a few coins."
        ];
        const msg = responses[Math.floor(Math.random() * responses.length)];

        return ctx.reply(`🙏 *Begging Result*\n\n${msg}\n\n💰 *Earned:* ${amount.toLocaleString()} coins`);
    }
};