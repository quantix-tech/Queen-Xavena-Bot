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
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(senderId);
        const inventory = user.inventory || {};
        const itemKeys = Object.keys(inventory);

        if (itemKeys.length === 0) {
            return ctx.reply(`🎒 *Your Inventory*\n\n_You don't own anything yet._\n\nUse \`${getPrefix()}shop\` to browse items.`);
        }

        // Group by type
        const groups = { weapon: [], passive: [], consumable: [], furniture: [], cosmetic: [], asset: [] };

        for (const itemId of itemKeys) {
            const item = getItem(itemId);
            if (!item) continue;
            const qty = inventory[itemId];
            groups[item.type]?.push(`${item.name} (x${qty})`);
        }

        let text = `🎒 *Your Inventory*\n\n`;
        const labels = {
            weapon: '⚔️ Weapons',
            passive: '⚡ Passive',
            consumable: '🧪 Consumables',
            furniture: '🛋️ Furniture',
            cosmetic: '✨ Cosmetics',
            asset: '🚗 Vehicles & Properties'
        };

        for (const [type, items] of Object.entries(groups)) {
            if (items.length === 0) continue;
            text += `┏━ ${labels[type]}\n`;
            items.forEach(i => text += `┃ ▸ ${i}\n`);
            text += `┗━━━━━━━━━━━━━━\n\n`;
        }

        await ctx.reply(text);
    }
};