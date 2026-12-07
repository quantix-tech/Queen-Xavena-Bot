import { getGroupMetadata, isSenderAdmin, isBotAdmin } from '../../lib/utils.js';

export default {
    command: 'acceptall',
    description: 'Approve all pending join requests',
    category: 'Group',
    ownerOnly: false,
    usage: 'acceptall',

    async execute(sock, m, args, ctx) {
        if (!m.key.remoteJid.endsWith('@g.us')) return ctx.reply('❌ This command only works in groups.');

        try {
            const metadata = await getGroupMetadata(sock, m.key.remoteJid);

            const isSender = await isSenderAdmin(sock, m.key.remoteJid, m.key.participant, metadata);
            const isBot = await isBotAdmin(sock, m.key.remoteJid, metadata);

            if (!isBot) {
                return ctx.reply('❌ I need to be an admin to approve requests.');
            }
            if (!isSender) {
                return ctx.reply('❌ Only group admins can use this command.');
            }

            const requests = await sock.groupRequestParticipantsList(m.key.remoteJid);

            if (!requests || requests.length === 0) {
                return ctx.reply('📭 *No Requests*\n\nNo pending join requests to approve.');
            }

            const jids = requests.map(r => r.jid || r.id).filter(Boolean);

            if (jids.length === 0) {
                return ctx.reply('❌ Could not extract user IDs from requests.');
            }

            await ctx.reply(`⏳ *Approving ${jids.length} requests...*`);

            let approved = 0;
            let failed = 0;
            const BATCH_SIZE = 50;

            for (let i = 0; i < jids.length; i += BATCH_SIZE) {
                const batch = jids.slice(i, i + BATCH_SIZE);
                try {
                    await sock.groupRequestParticipantsUpdate(m.key.remoteJid, batch, 'approve');
                    approved += batch.length;
                } catch (err) {
                    failed += batch.length;
                }
                if (i + BATCH_SIZE < jids.length) {
                    await new Promise(r => setTimeout(r, 1500));
                }
            }

            await ctx.reply(
                `✅ *Approve Complete*\n\n` +
                `*Approved:* ${approved}\n` +
                `*Failed:* ${failed}\n` +
                `*Total Requests:* ${jids.length}`
            );
        } catch (err) {
            console.error('AcceptAll error:', err);
            await ctx.reply(`❌ Failed to approve requests.\n_Error: ${err.message}_`);
        }
    }
};