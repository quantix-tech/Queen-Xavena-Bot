import { getPrefix } from '../../lib/config.js';
import { getUser, removeCoins, addCoins } from '../../lib/economy.js';
import { isSupremeOwner, getRealJid, extractRawId } from '../../lib/utils.js';

export default {
    command: 'give',
    aliases: ['gift', 'transfer', 'pay'],
    description: 'Gift coins to another user',
    category: 'Economy',
    ownerOnly: false,
    usage: 'give @user <amount>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        
        // 👇 RESOLVE SENDER TO PHONE NUMBER
        const senderId = await getRealJid(senderJid, sock);
        
        let targetJid = null;
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
        }

        if (!targetJid) {
            return ctx.reply(`💸 *Gift*\n\nUsage: \`${prefix}give @user <amount>\``);
        }

        // 👇 RESOLVE TARGET TO PHONE NUMBER (THE KEY FIX)
        const targetId = await getRealJid(targetJid, sock);

        if (targetId === senderId) {
            return ctx.reply('❌ You cannot gift yourself.');
        }

        const amount = parseInt(args[args.length - 1]);
        if (isNaN(amount) || amount <= 0) return ctx.reply('❌ Provide a valid amount.');

        const isSupreme = await isSupremeOwner(m, sock);
        const senderUser = getUser(senderId);

        if (!isSupreme && senderUser.wallet < amount) {
            return ctx.reply(`❌ Not enough coins. Wallet: ${senderUser.wallet.toLocaleString()}`);
        }

        if (!isSupreme) removeCoins(senderId, amount);
        addCoins(targetId, amount);

        // Get names for display
        let senderName = senderId;
        let targetName = targetId;
        let targetMentionJid = targetJid;

        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await sock.groupMetadata(jid);
                
                const senderP = metadata.participants.find(p => extractRawId(p.id) === senderId || (p.phoneNumber && extractRawId(p.phoneNumber) === senderId));
                if (senderP) senderName = senderP.notify || senderP.name || senderId;

                const targetP = metadata.participants.find(p => extractRawId(p.id) === targetId || (p.phoneNumber && extractRawId(p.phoneNumber) === targetId));
                if (targetP) {
                    targetName = targetP.notify || targetP.name || targetId;
                    targetMentionJid = targetP.id;
                }
            } catch (e) {}
        }

        return ctx.reply(
            `✅ *Gift Sent!*\n\n` +
            `📤 *From:* @${senderName}\n` +
            `📥 *To:* @${targetName}\n` +
            `💰 *Amount:* ${amount.toLocaleString()} coins`,
            { mentions: [senderJid, targetMentionJid] }
        );
    }
};