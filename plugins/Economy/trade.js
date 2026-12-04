import { getPrefix } from '../../lib/config.js';
import { getUser, addCoins, removeCoins, addItem, removeItem } from '../../lib/economy.js';
import { getItem } from '../../lib/shopItems.js';
import { extractRawId, getRealJid, getGroupMetadata } from '../../lib/utils.js';

const activeTrades = new Map(); // jid -> { sender, target, itemId, qty, coins, timeout }

export default {
    command: 'trade',
    aliases: ['swap'],
    description: 'Trade items or coins with another user',
    category: 'Economy',
    ownerOnly: false,
    usage: 'trade @user <item> [qty] | trade accept | trade reject',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = await getRealJid(senderJid, sock);

        const action = args[0]?.toLowerCase();

        // ─── ACCEPT / REJECT ───
        if (action === 'accept' || action === 'reject') {
            const trade = activeTrades.get(jid);
            if (!trade) return ctx.reply('❌ No active trade in this chat.');
            
            if (trade.target !== senderId) {
                return ctx.reply('❌ This trade isn\'t for you.');
            }

            clearTimeout(trade.timeout);
            activeTrades.delete(jid);

            if (action === 'reject') {
                return ctx.reply(`❌ *Trade Rejected*\n\n@${trade.senderId} your offer was declined.`, { mentions: [trade.senderJid] });
            }

            // Execute the trade
            const senderUser = getUser(trade.senderId);
            const targetUser = getUser(trade.target);

            // Check if sender still has items
            if (trade.itemId && (!senderUser.inventory[trade.itemId] || senderUser.inventory[trade.itemId] < trade.qty)) {
                return ctx.reply('❌ Trade failed: Sender no longer has the item.');
            }
            if (trade.coins > 0 && senderUser.wallet < trade.coins) {
                return ctx.reply('❌ Trade failed: Sender no longer has the coins.');
            }

            // Execute
            if (trade.itemId) {
                for (let i = 0; i < trade.qty; i++) {
                    removeItem(trade.senderId, trade.itemId);
                    addItem(trade.target, trade.itemId);
                }
            }
            if (trade.coins > 0) {
                removeCoins(trade.senderId, trade.coins);
                addCoins(trade.target, trade.coins);
            }

            return ctx.reply(
                `✅ *Trade Complete!*\n\n` +
                `📤 *From:* @${trade.senderId}\n` +
                `📥 *To:* @${trade.target}\n\n` +
                (trade.itemId ? `🎁 *Item:* ${getItem(trade.itemId).name} (x${trade.qty})\n` : '') +
                (trade.coins > 0 ? `💰 *Coins:* ${trade.coins.toLocaleString()}\n` : ''),
                { mentions: [trade.senderJid, trade.targetJid] }
            );
        }

        // ─── CREATE TRADE ───
        let targetJid = null;
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
        }

        if (!targetJid) {
            return ctx.reply(`🤝 *Trade*\n\nUsage: \`${prefix}trade @user <item> [qty]\`\nOr: \`${prefix}trade @user <amount>c\` for coins\n\n_Examples:_\n\`${prefix}trade @john lambo\`\n\`${prefix}trade @john lambo 2\`\n\`${prefix}trade @john 5000c\``);
        }

        const targetId = await getRealJid(targetJid, sock);
        if (targetId === senderId) return ctx.reply('❌ You cannot trade with yourself.');

        // Parse item or coins
        let itemId = null;
        let qty = 1;
        let coins = 0;

        const lastArg = args[args.length - 1]?.toLowerCase();
        if (lastArg?.endsWith('c')) {
            coins = parseInt(lastArg.slice(0, -1));
            if (isNaN(coins) || coins <= 0) return ctx.reply('❌ Invalid coin amount.');
        } else {
            itemId = args.find(a => getItem(a.toLowerCase()))?.toLowerCase();
            if (!itemId) return ctx.reply('❌ Invalid item. Check `.shop` for available items.');
            
            const qtyArg = args.find(a => /^\d+$/.test(a));
            if (qtyArg) qty = parseInt(qtyArg);
            if (qty < 1) return ctx.reply('❌ Quantity must be at least 1.');
        }

        // Verify sender owns the item
        const senderUser = getUser(senderId);
        if (itemId) {
            if (!senderUser.inventory[itemId] || senderUser.inventory[itemId] < qty) {
                return ctx.reply(`❌ You don't have ${qty} ${getItem(itemId).name} to trade.`);
            }
        } else if (coins > 0) {
            if (senderUser.wallet < coins) {
                return ctx.reply(`❌ You don't have enough coins.`);
            }
        }

        // Get target name
        let targetName = targetId;
        let targetMentionJid = targetJid;
        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await getGroupMetadata(sock, jid);
                const targetP = metadata.participants.find(p => extractRawId(p.id) === targetId || (p.phoneNumber && extractRawId(p.phoneNumber) === targetId));
                if (targetP) {
                    targetName = targetP.notify || targetP.name || targetId;
                    targetMentionJid = targetP.id;
                }
            } catch (e) {}
        }

        // Create pending trade
        const trade = {
            senderId,
            senderJid,
            target: targetId,
            targetJid: targetMentionJid,
            itemId,
            qty,
            coins,
            timeout: setTimeout(() => {
                activeTrades.delete(jid);
                sock.sendMessage(jid, { text: `⏰ *Trade Expired*\n\nThe trade offer between @${senderId} and @${targetName} expired.`, mentions: [senderJid, targetMentionJid] }).catch(() => {});
            }, 60000) // 60s expiry
        };
        activeTrades.set(jid, trade);

        return ctx.reply(
            `🤝 *TRADE OFFER*\n\n` +
            `📤 *From:* @${senderId}\n` +
            `📥 *To:* @${targetName}\n\n` +
            (itemId ? `🎁 *Offering:* ${getItem(itemId).name} (x${qty})\n` : '') +
            (coins > 0 ? `💰 *Offering:* ${coins.toLocaleString()} coins\n` : '') +
            `\n*Reply:*\n\`${prefix}trade accept\` — Accept\n\`${prefix}trade reject\` — Decline\n\n_Offer expires in 60 seconds._`,
            { mentions: [senderJid, targetMentionJid] }
        );
    }
};