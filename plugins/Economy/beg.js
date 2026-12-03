import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, addCoins } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner } from '../../lib/utils.js';

// Temp memory for beg cooldowns
const begCooldowns = new Map();

export default {
    command: 'beg',
    description: 'Beg for spare change',
    category: 'Economy',
    ownerOnly: false,
    usage: 'beg',

    async execute(sock, m, args, ctx) {
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const isSupreme = await isSupremeOwner(m, sock);
        const now = Date.now();
        
        const COOLDOWN = 5 * 60 * 1000; // 5 minutes
        const lastBeg = begCooldowns.get(senderId) || 0;

        if (now - lastBeg < COOLDOWN) {
            const timeLeft = COOLDOWN - (now - lastBeg);
            const mins = Math.floor(timeLeft / 60000);
            const secs = Math.floor((timeLeft % 60000) / 1000);
            return ctx.reply(`🙏 *Please wait...*\n\nPeople are tired of you. Try again in *${mins}m ${secs}s*.`);
        }

        const responses = [
            "A kind stranger gave you some coins.",
            "You found a coin on the floor.",
            "Someone took pity on you.",
            "You begged at the market and got a few coins."
        ];
        
        const amount = Math.floor(Math.random() * (50 - 10 + 1)) + 10;
        if (!isSupreme) addCoins(senderId, amount);
        
        begCooldowns.set(senderId, now);

        const msg = responses[Math.floor(Math.random() * responses.length)];

        return ctx.reply(`🙏 *Begging Result*\n\n${msg}\n\n💰 *Earned:* ${amount.toLocaleString()} coins`);
    }
};