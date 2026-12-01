import { getPrefix } from '../../lib/config.js';

export default {
    command: 'vote',
    description: 'Create a poll in the group',
    category: 'Group',
    ownerOnly: false,
    usage: 'vote <question> | <option1> | <option2>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const input = args.join(' ');
        
        const parts = input.split('|').map(s => s.trim());
        if (parts.length < 3) {
            return ctx.reply(`🗳️ *Create Poll*\n\nUsage: \`${prefix}vote Question | Option 1 | Option 2\``);
        }

        const question = parts[0];
        const options = parts.slice(1);

        try {
            await sock.sendMessage(m.key.remoteJid, {
                poll: {
                    name: question,
                    values: options,
                    selectableCount: 1
                }
            }, { quoted: m });
        } catch (e) {
            await ctx.reply(`❌ Failed to create poll: ${e.message}`);
        }
    }
};