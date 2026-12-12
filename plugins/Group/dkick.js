import { getGroupMetadata, isSenderAdmin, isBotAdmin, extractRawId } from '../../lib/utils.js';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'dkick',
    aliases: ['kickdel', 'silentkick', 'vanish'],
    description: 'Kicks a user and deletes the command message silently',
    category: 'Group',
    ownerOnly: false,
    usage: 'dkick @user OR dkick (reply)',

    async execute(sock, m, args, ctx) {
        const jid = m.key.remoteJid;
        const prefix = getPrefix();

        // 1. Must be a group
        if (!jid.endsWith('@g.us')) {
            return ctx.reply('❌ This command only works in groups.');
        }

        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const botId = extractRawId(sock.user.id);

        // 2. Determine target
        let targetJid = null;
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
        } else if (ctx.quoted) {
            targetJid = ctx.quoted.sender;
        }

        if (!targetJid) {
            return ctx.reply(`🥾 *Delete & Kick*\n\nUsage: \`${prefix}dkick @user\`\nOr reply to their message with \`${prefix}dkick\``);
        }

        const targetId = extractRawId(targetJid);

        // 3. Basic Safety Checks
        if (targetId === senderId) {
            return ctx.reply('❌ You cannot kick yourself.');
        }
        if (targetId === botId) {
            return ctx.reply('❌ You cannot kick me.');
        }

        try {
            const metadata = await getGroupMetadata(sock, jid);

            // 4. Check Bot Permissions
            const isBot = await isBotAdmin(sock, jid, metadata);
            if (!isBot) {
                return ctx.reply('❌ I need to be an admin to kick users and delete messages.');
            }

            // 5. Check Sender Permissions
            const isSender = await isSenderAdmin(sock, jid, m.key.participant, metadata);
            if (!isSender) {
                return ctx.reply('❌ Only group admins can use this command.');
            }

            // 6. Check Target Permissions (Don't kick the group creator)
            const targetParticipant = metadata.participants.find(p => 
                extractRawId(p.id) === targetId || 
                (p.phoneNumber && extractRawId(p.phoneNumber) === targetId)
            );

            if (targetParticipant?.admin === 'superadmin') {
                return ctx.reply('❌ I cannot kick the group creator.');
            }

            // ─── EXECUTION ───
            
            // 7. Delete the command message first
            try {
                await sock.sendMessage(jid, { delete: m.key });
            } catch (delErr) {
                console.error('[dkick] Failed to delete command message:', delErr.message);
            }

            // 8. Kick the user
            await sock.groupParticipantsUpdate(jid, [targetParticipant?.id || targetJid], 'remove');

        } catch (err) {
            console.error('[dkick] Error:', err);
            // Only reply with the error if we haven't deleted the command yet, or if it's a critical failure
            try { await ctx.reply(`❌ Failed to kick user: ${err.message}`); } catch (e) {}
        }
    }
};