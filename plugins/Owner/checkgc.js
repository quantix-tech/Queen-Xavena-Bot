import { getPrefix } from '../../lib/config.js';
import { extractRawId } from '../../lib/utils.js';

export default {
    command: 'checkgc',
    aliases: ['gcstats', 'mygc', 'groupcount', 'gc'],
    description: 'Check how many groups the bot is in',
    category: 'Owner',
    ownerOnly: true,
    usage: 'checkgc',

    async execute(sock, m, args, ctx) {
        await ctx.react('📊');

        try {
            const groups = await sock.groupFetchAllParticipating();
            const groupList = Object.values(groups);

            if (groupList.length === 0) {
                await ctx.react('❌');
                return ctx.reply('📭 *Bot Groups*\n\nThe bot is not in any groups.');
            }

            const botId = extractRawId(sock.user.id);

            // Enrich each group with the bot's admin status + participant count
            const enriched = groupList.map(g => {
                const me = g.participants?.find(p =>
                    extractRawId(p.id) === botId ||
                    (p.phoneNumber && extractRawId(p.phoneNumber) === botId)
                );
                const isAdmin = me?.admin === 'admin' || me?.admin === 'superadmin';
                return {
                    id: g.id,
                    name: g.subject || g.id.split('@')[0],
                    isAdmin,
                    size: g.participants?.length || 0
                };
            });

            const adminCount = enriched.filter(g => g.isAdmin).length;
            const memberCount = enriched.length - adminCount;

            // Sort alphabetically
            enriched.sort((a, b) => a.name.localeCompare(b.name));

            let text = `📊 *Bot Group Stats*\n\n`;
            text += `🔢 *Total:* ${enriched.length} group${enriched.length === 1 ? '' : 's'}\n`;
            text += `👑 *Admin in:* ${adminCount}\n`;
            text += `👤 *Member in:* ${memberCount}\n\n`;

            const limit = 15;
            const shown = enriched.slice(0, limit);

            text += `📋 *Groups:*\n`;
            shown.forEach((g, i) => {
                const icon = g.isAdmin ? '👑' : '👤';
                text += `${i + 1}. ${icon} ${g.name} (${g.size})\n`;
            });

            if (enriched.length > limit) {
                text += `\n_...and ${enriched.length - limit} more group${enriched.length - limit === 1 ? '' : 's'}_`;
            }

            await ctx.reply(text);
     
        } catch (err) {
            console.error('[checkgc]', err);
       
            await ctx.reply(`❌ Failed to fetch groups: ${err.message}`);
        }
    }
};