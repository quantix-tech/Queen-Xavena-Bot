import { getPrefix } from '../../lib/config.js';
import { getUser, saveUser, removeCoins } from '../../lib/economy.js';
import { extractRawId, getRealJid, getGroupMetadata } from '../../lib/utils.js';

export default {
    command: 'marry',
    aliases: ['propose'],
    description: 'Propose to another user (+10% task bonus)',
    category: 'Economy',
    ownerOnly: false,
    usage: 'marry @user | marry divorce',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderJid = m.key.participant || m.key.remoteJid;
        const senderId = extractRawId(senderJid);
        const action = args[0]?.toLowerCase();
        const senderUser = getUser(senderId);

        if (action === 'divorce') {
            if (!senderUser.marriedTo) return ctx.reply('❌ You are not married.');
            const partnerId = senderUser.marriedTo;
            const partner = getUser(partnerId);
            senderUser.marriedTo = null;
            partner.marriedTo = null;
            saveUser(senderId, senderUser);
            saveUser(partnerId, partner);
            removeCoins(senderId, 5000);
            return ctx.reply(`💔 *DIVORCE FINALIZED*\n\nYou paid *5,000 coins* in legal fees.`);
        }

        if (senderUser.marriedTo) return ctx.reply(`💍 You are already married.`);

        let targetJid = null;
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
        }

        if (!targetJid) return ctx.reply(`💍 *Marriage*\n\nUsage: \`${prefix}marry @user\`\n\`${prefix}marry divorce\``);

        const targetId = extractRawId(targetJid);
        if (targetId === senderId) return ctx.reply('❌ You cannot marry yourself.');

        const targetUser = getUser(targetId);
        if (targetUser.marriedTo) return ctx.reply(`❌ That user is already married.`);

        // Get names
        let senderName = m.pushName || senderId;
        let targetName = targetId;
        if (jid.endsWith('@g.us')) {
            try {
                const metadata = await getGroupMetadata(sock, jid);
                const sP = metadata.participants.find(p => extractRawId(p.id) === senderId);
                if (sP?.notify || sP?.name) senderName = sP.notify || sP.name;
                const targetReal = await getRealJid(targetJid, sock);
                const tP = metadata.participants.find(p =>
                    extractRawId(p.id) === targetId || extractRawId(p.id) === targetReal ||
                    (p.phoneNumber && extractRawId(p.phoneNumber) === targetId) ||
                    (p.lid && extractRawId(p.lid) === targetId)
                );
                if (tP?.notify || tP?.name) targetName = tP.notify || tP.name;
            } catch (e) {}
        }

        senderUser.marriedTo = targetId;
        targetUser.marriedTo = senderId;
        saveUser(senderId, senderUser);
        saveUser(targetId, targetUser);

        return ctx.reply(
            `💍 *MARRIAGE!*\n\n` +
            `${senderName} and ${targetName} are now married!\n\n` +
            `_+10% task bonus for both parties._`
        );
    }
};