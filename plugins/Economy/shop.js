import { getPrefix } from '../../lib/config.js';
import { SHOP_ITEMS } from '../../lib/shopItems.js';

export default {
    command: 'shop',
    aliases: ['store', 'market'],
    description: 'View the economy shop',
    category: 'Economy',
    ownerOnly: false,
    usage: 'shop',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        
        let text = `🛒 *QUEEN XAVENA SHOP*\n\n`;
        text += `_Use \`${prefix}buy <item>\` to purchase._\n\n`;

        const groups = {
            weapon: '⚔️ WEAPONS (FOR HUNTING)',
            passive: '⚡ PASSIVE UTILITIES',
            consumable: '🧪 CONSUMABLES',
            furniture: '🛋️ FURNITURE',
            cosmetic: '✨ COSMETICS',
            asset: '🚗 VEHICLES & PROPERTIES'
        };

        for (const [type, title] of Object.entries(groups)) {
            const items = Object.values(SHOP_ITEMS).filter(i => i.type === type);
            if (items.length === 0) continue;

            text += `┏━ ${title}\n`;
            items.forEach(item => {
                text += `┃ ▸ *${item.name}*\n`;
                text += `┃   💰 ${item.price.toLocaleString()} coins\n`;
                text += `┃   📝 _${item.description}_\n`;
                text += `┃   🔑 \`${prefix}buy ${item.id}\`\n`;
                text += `┃\n`;
            });
            text += `┗━━━━━━━━━━━━━━\n\n`;
        }

        await ctx.reply(text);
    }
};