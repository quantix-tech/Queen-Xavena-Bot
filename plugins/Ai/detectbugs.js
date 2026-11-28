import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'detectbugs',
    aliases: ['bugs', 'checkcode'],
    description: 'Detect bugs in a piece of code',
    category: 'AI',
    ownerOnly: false,
    usage: 'detectbugs <code> OR reply to a message with code',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        let code = args.join(' ');

        if (!code && ctx.quoted && ctx.quoted.text) {
            code = ctx.quoted.text;
        }

        if (!code) {
            return ctx.reply(`🐛 *Bug Detector*\n\nUsage: \`${prefix}detectbugs <code>\`\nOr reply to a message with code and type \`${prefix}detectbugs\``);
        }

        await ctx.react('⏳');

        try {
            const url = `https://prexzyapis.com/ai/detectbugs?code=${encodeURIComponent(code)}`;
            const res = await axios.get(url, { timeout: 30000 });
            
            const result = res.data.result || res.data.bugs || res.data.message || JSON.stringify(res.data);
            
            await ctx.reply(`🐛 *Bug Report*\n\n${result}`);
            await ctx.react('✅');
        } catch (err) {
            console.error('[detectbugs]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed to analyze code: ${err.message}`);
        }
    }
};