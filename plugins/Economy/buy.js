import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addItem } from '../../lib/economy.js';
import { getItem } from '../../lib/shopItems.js';
import { isSupremeOwner, extractRawId } from '../../lib/utils.js';

export default {
    command: 'buy',
    description: 'Buy an item from the shop',
    category: 'Economy',
    ownerOnly: false,
    usage: 'buy <item>',

    async execute(sock, m, args, ctx) {
        const itemId = args[0]?.toLowerCase();
        const item = getItem(itemId);

        if (!item) {
            return ctx.reply(`❌ Unknown item. Check \`.shop\` for available items.`);
        }

        const rawId = extractRawId(m.key.participant || m.key.remoteJid);
        const user = getUser(rawId);
        const isSupreme = await isSupremeOwner(m, sock);
        
        if (!isSupreme) {
            if (user.wallet < item.price) {
                return ctx.reply(`❌ You don't have enough coins!\n\n*Item:* ${item.name}\n*Price:* ${item.price.toLocaleString()} coins\n*Your Wallet:* ${user.wallet.toLocaleString()} coins`);
            }
            removeCoins(rawId, item.price);
        }

        addItem(rawId, itemId);

        return ctx.reply(`✅ *Purchase Successful!*\n\n🎁 *Item:* ${item.name}\n💰 *Price:* ${isSupreme ? 'FREE (Owner)' : item.price.toLocaleString() + ' coins'}\n\n_Added to your inventory._`);
    }
};