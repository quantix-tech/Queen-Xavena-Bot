import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins, isSupremeId } from '../../lib/economy.js';
import { extractRawId, getGroupMetadata } from '../../lib/utils.js';

export default {
    command: 'give',
    aliases: ['gift', 'pay', 'transfer'],
    description: 'Gift coins to another user',
    category: 'Economy',
    ownerOnly: false,
    usage: 'give @user <amount>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = extractRawId(senderJid);

        // ─── Determine target ───
        let targetJid = null;
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
        }

        if (!targetJid) {
            return ctx.reply(`💸 *Gift*\n\nUsage: \`${prefix}give @user <amount>\`\nOr reply to their message with \`${prefix}give <amount>\``);
        }

        const targetId = extractRawId(targetJid);
        if (targetId === senderId) return ctx.reply('❌ You cannot gift yourself.');

        // ─── Parse amount ───
        const amount = parseInt(args[args.length - 1]);
        if (isNaN(amount) || amount <= 0) return ctx.reply('❌ Provide a valid amount.');

        const isSupreme = isSupremeId(senderId);
        const senderUser = getUser(senderId);

        if (!isSupreme && senderUser.wallet < amount) {
            return ctx.reply(`❌ Not enough coins.\n*Your Wallet:* ${senderUser.wallet.toLocaleString()}`);
        }

        // ─── Transfer ───
        if (!isSupreme) removeCoins(senderId, amount);
        addCoins(targetId, amount);

        // ─── Get push names (WhatsApp display names) ───
        let senderName = m.pushName || senderId;
        let targetName = targetId;
        let targetParticipant = null;

        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await getGroupMetadata(sock, jid);
                
                // Sender's name from group metadata
                const senderP = metadata.participants.find(p => 
                    extractRawId(p.id) === senderId || 
                    (p.phoneNumber && extractRawId(p.phoneNumber) === senderId)
                );
                if (senderP?.notify || senderP?.name) {
                    senderName = senderP.notify || senderP.name;
                }

                // Target's name from group metadata
                targetParticipant = metadata.participants.find(p => 
                    extractRawId(p.id) === targetId || 
                    (p.phoneNumber && extractRawId(p.phoneNumber) === targetId)
                );
                if (targetParticipant?.notify || targetParticipant?.name) {
                    targetName = targetParticipant.notify || targetParticipant.name;
                }
            } catch (e) {}
        } else {
            // In DM: sender is self, target is the chat partner
            senderName = m.pushName || senderId;
            targetName = targetId;
            // Try quoted message's pushName
            if (ctx.quoted && m.message?.extendedTextMessage?.contextInfo?.quotedMessage) {
                // WhatsApp doesn't give pushName for quoted messages directly
                // Fall back to number display
                targetName = targetId;
            }
        }

        return ctx.reply(
            `✅ *Gift Sent!*\n\n` +
            `📤 *From:* ${senderName}\n` +
            `📥 *To:* ${targetName}\n` +
            `💰 *Amount:* ${amount.toLocaleString()} coins`
        );
    }
};