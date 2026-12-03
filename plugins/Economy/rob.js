import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, removeCoins, addCoins, removeItem } from '../../lib/economy.js';
import { extractRawId, isSupremeOwner, getGroupMetadata } from '../../lib/utils.js';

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
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = extractRawId(senderJid);
        const isSupreme = await isSupremeOwner(m, sock);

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

        // 👇 USE GROUP METADATA TO GET THE EXACT JID FOR TAGGING
        let mentionJid = targetJid;
        let displayId = targetId;

        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await getGroupMetadata(sock, jid);
                const participant = metadata.participants.find(p => 
                    extractRawId(p.id) === targetId || 
                    (p.phoneNumber && extractRawId(p.phoneNumber) === targetId)
                );
                if (participant) {
                    mentionJid = participant.id;
                    displayId = extractRawId(participant.id);
                }
            } catch (e) {}
        }

        if (targetUser.wallet < 100) {
            return ctx.reply(
                `🕵️ *Target is broke!*\n\n@${displayId} only has ${targetUser.wallet} coins in their wallet. Not worth the effort.`,
                { mentions: [mentionJid] }
            );
        }

        // Check for Target's Shield
        if (targetUser.inventory['shield'] && targetUser.inventory['shield'] > 0) {
            removeItem(targetId, 'shield');
            
            const penalty = isSupreme ? 0 : Math.floor(senderUser.wallet * 0.10);
            if (!isSupreme && penalty > 0) {
                removeCoins(senderId, penalty);
            }

            return ctx.reply(
                `🛡️ *Robbery Failed!*\n\n@${displayId} had a *Shield* which blocked your attempt! The shield broke, and you lost *${penalty.toLocaleString()} coins* as a penalty.`,
                { mentions: [mentionJid] }
            );
        }

        // Calculate Success Rate
        const hasClover = senderUser.inventory['clover'] && senderUser.inventory['clover'] > 0;
        const successRate = hasClover ? 0.55 : 0.40;
        const isSuccess = Math.random() < successRate;

        if (isSuccess) {
            const stealPercent = Math.random() * (0.25 - 0.10) + 0.10;
            let stolenAmount = Math.floor(targetUser.wallet * stealPercent);
            
            if (stolenAmount > 5000) stolenAmount = 5000;
            if (stolenAmount < 10) stolenAmount = 10;

            removeCoins(targetId, stolenAmount);
            if (!isSupreme) addCoins(senderId, stolenAmount);

            senderUser.wins += 1;
            saveUser(senderId, senderUser);

            return ctx.reply(
                `🦹 *Robbery Successful!*\n\nYou robbed @${displayId} and got away with *${stolenAmount.toLocaleString()} coins*!\n\n${hasClover ? '🍀 _Your Lucky Clover helped you!_ ' : ''}`,
                { mentions: [mentionJid] }
            );
        } else {
            const penalty = isSupreme ? 0 : Math.floor(senderUser.wallet * 0.10);
            
            if (!isSupreme && penalty > 0) {
                removeCoins(senderId, penalty);
            }

            senderUser.losses += 1;
            saveUser(senderId, senderUser);

            return ctx.reply(
                `🚨 *Robbery Failed!*\n\n@${displayId} caught you trying to rob them! You fled the scene and dropped *${penalty.toLocaleString()} coins* in the process.`,
                { mentions: [mentionJid] }
            );
        }
    }
};