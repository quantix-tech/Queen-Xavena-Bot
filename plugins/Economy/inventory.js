import { getPrefix } from '../../lib/config.js';
import { getUser } from '../../lib/economy.js';
import { getItem } from '../../lib/shopItems.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'inventory',
    aliases: ['inv', 'items'],
    description: 'View your inventory',
    category: 'Economy',
    ownerOnly: false,
    usage: 'inventory',

    async execute(sock, m, args, ctx) {
        const rawId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(rawId);
        const inventory = user.inventory || {};

        const itemKeys = Object.keys(inventory);
        
        if (itemKeys.length === 0) {
            return ctx.reply(`🎒 *Your Inventory*\n\n_You don't own anything yet._\n\nUse \`.shop\` to browse items.`);
        }

        let text = `🎒 *Your Inventory*\n\n`;
        
        for (const itemId of itemKeys) {
            const item = getItem(itemId);
            const qty = inventory[itemId];
            
            if (item) {
                text += `▸ *${item.name}* (x${qty})\n`;
                text += `  📝 _${item.description}_\n\n`;
            } else {
                text += `▸ *${itemId}* (x${qty})\n\n`;
            }
        }

        await ctx.reply(text);
    }
};