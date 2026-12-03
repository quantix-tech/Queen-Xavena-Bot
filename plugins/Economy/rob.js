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

        if (!targetJid) return ctx.reply(`🦹 *Robbery*\n\nUsage: \`${prefix}rob @user\``);

        const targetId = extractRawId(targetJid);
        if (targetId === senderId) return ctx.reply('❌ You cannot rob yourself.');
        if (targetId === extractRawId(sock.user.id)) return ctx.reply('❌ You cannot rob the bot.');

        const senderUser = getUser(senderId);
        const targetUser = getUser(targetId);

        // 👇 GET NAME FROM GROUP METADATA
        let targetName = targetId;
        let targetMentionJid = targetJid;

        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await getGroupMetadata(sock, jid);
                const targetP = metadata.participants.find(p => extractRawId(p.id) === targetId);
                if (targetP) {
                    targetName = targetP.notify || targetP.name || targetId;
                    targetMentionJid = targetP.id;
                }
            } catch (e) {}
        }

        if (targetUser.wallet < 100) {
            return ctx.reply(
                `🕵️ *Target is broke!*\n\n@${targetName} only has ${targetUser.wallet} coins. Not worth it.`,
                { mentions: [targetMentionJid] }
            );
        }

        // Shield check
        if (targetUser.inventory['shield'] && targetUser.inventory['shield'] > 0) {
            removeItem(targetId, 'shield');
            const penalty = isSupreme ? 0 : Math.floor(senderUser.wallet * 0.10);
            if (!isSupreme && penalty > 0) removeCoins(senderId, penalty);

            return ctx.reply(
                `🛡️ *Robbery Failed!*\n\n@${targetName} had a *Shield*! Shield broke, and you lost *${penalty.toLocaleString()} coins*.`,
                { mentions: [targetMentionJid] }
            );
        }

        // Success roll
        const hasClover = senderUser.inventory['clover'] && senderUser.inventory['clover'] > 0;
        const successRate = hasClover ? 0.55 : 0.40;
        const isSuccess = Math.random() < successRate;

        if (isSuccess) {
            const stealPercent = Math.random() * (0.25 - 0.10) + 0.10;
            let stolenAmount = Math.min(Math.floor(targetUser.wallet * stealPercent), 5000);
            if (stolenAmount < 10) stolenAmount = 10;

            removeCoins(targetId, stolenAmount);
            if (!isSupreme) addCoins(senderId, stolenAmount);
            senderUser.wins += 1;
            saveUser(senderId, senderUser);

            return ctx.reply(
                `🦹 *Robbery Successful!*\n\nYou robbed @${targetName} and got away with *${stolenAmount.toLocaleString()} coins*!${hasClover ? '\n🍀 _Clover bonus applied._' : ''}`,
                { mentions: [targetMentionJid] }
            );
        } else {
            const penalty = isSupreme ? 0 : Math.floor(senderUser.wallet * 0.10);
            if (!isSupreme && penalty > 0) removeCoins(senderId, penalty);
            senderUser.losses += 1;
            saveUser(senderId, senderUser);

            return ctx.reply(
                `🚨 *Robbery Failed!*\n\n@${targetName} caught you! You dropped *${penalty.toLocaleString()} coins* running away.`,
                { mentions: [targetMentionJid] }
            );
        }
    }
};