import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, removeCoins, addCoins, removeItem } from '../../lib/economy.js';
import { extractRawId, getRealJid, isSupremeOwner } from '../../lib/utils.js';

export default {
    command: 'rob',
    aliases: ['steal'],
    description: 'Attempt to rob another user',
    category: 'Economy',
    ownerOnly: false,
    usage: 'rob @user',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const isSupreme = await isSupremeOwner(m, sock);

        // 1. Determine Target
        let targetJid = null;
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
        }

        if (!targetJid) {
            return ctx.reply(`🦹 *Robbery*\n\nUsage: \`${prefix}rob @user\``);
        }

        const targetId = extractRawId(targetJid);
        
        if (targetId === senderId) {
            return ctx.reply('❌ You cannot rob yourself.');
        }

        if (targetId === extractRawId(sock.user.id)) {
            return ctx.reply('❌ You cannot rob the bot.');
        }

        const senderUser = getUser(senderId);
        const targetUser = getUser(targetId);

        // Check if target has any money
        if (targetUser.wallet < 100 && !isSupreme) {
            return ctx.reply(`🕵️ *Target is broke!*\n\n@${targetId} only has ${targetUser.wallet} coins in their wallet. Not worth the effort.`, { mentions: [targetJid] });
        }

        // 2. Check for Target's Shield
        if (targetUser.inventory['shield'] && targetUser.inventory['shield'] > 0) {
            removeItem(targetId, 'shield');
            
            const penalty = isSupreme ? 0 : Math.floor(senderUser.wallet * 0.10);
            if (!isSupreme && penalty > 0) {
                removeCoins(senderId, penalty);
            }

            return ctx.reply(`🛡️ *Robbery Failed!*\n\n@${targetId} had a *Shield* which blocked your attempt! The shield broke, and you lost *${penalty.toLocaleString()} coins* as a penalty.`, { mentions: [targetJid] });
        }

        // 3. Calculate Success Rate (40% base, 55% with Clover)
        const hasClover = senderUser.inventory['clover'] && senderUser.inventory['clover'] > 0;
        const successRate = hasClover ? 0.55 : 0.40;
        const isSuccess = Math.random() < successRate;

        if (isSuccess) {
            // Success: Steal 10% to 25% of their wallet
            const stealPercent = Math.random() * (0.25 - 0.10) + 0.10;
            let stolenAmount = Math.floor(targetUser.wallet * stealPercent);
            
            // Cap at 5000 coins per rob (prevent ruining the economy instantly)
            if (stolenAmount > 5000) stolenAmount = 5000;
            if (stolenAmount < 10) stolenAmount = 10;

            removeCoins(targetId, stolenAmount);
            if (!isSupreme) addCoins(senderId, stolenAmount);

            // Increment wins
            senderUser.wins += 1;
            saveUser(senderId, senderUser);

            return ctx.reply(`🦹 *Robbery Successful!*\n\nYou robbed @${targetId} and got away with *${stolenAmount.toLocaleString()} coins*!\n\n${hasClover ? '🍀 _Your Lucky Clover helped you!_ ' : ''}`, { mentions: [targetJid] });
        } else {
            // Failure: Lose 10% of your wallet
            const penalty = isSupreme ? 0 : Math.floor(senderUser.wallet * 0.10);
            
            if (!isSupreme && penalty > 0) {
                removeCoins(senderId, penalty);
            }

            // Increment losses
            senderUser.losses += 1;
            saveUser(senderId, senderUser);

            return ctx.reply(`🚨 *Robbery Failed!*\n\n@${targetId} caught you trying to rob them! You fled the scene and dropped *${penalty.toLocaleString()} coins* in the process.`, { mentions: [targetJid] });
        }
    }
};