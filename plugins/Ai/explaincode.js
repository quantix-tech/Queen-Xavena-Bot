import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'explaincode',
    aliases: ['explain'],
    description: 'Explain what a piece of code does',
    category: 'AI',
    ownerOnly: false,
    usage: 'explaincode <code> OR reply to a message with code',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        let code = args.join(' ');

        // If replying to a message, use the quoted text instead
        if (!code && ctx.quoted && ctx.quoted.text) {
            code = ctx.quoted.text;
        }

        if (!code) {
            return ctx.reply(`🤖 *Code Explainer*\n\nUsage: \`${prefix}explaincode <code>\`\nOr reply to a message with code and type \`${prefix}explaincode\``);
        }

        await ctx.react('⏳');

        try {
            const url = `https://prexzyapis.com/ai/explaincode?code=${encodeURIComponent(code)}&lang=en`;
            const res = await axios.get(url, { timeout: 30000 });
            
            // Adjust 'result' based on the actual API response structure
            const result = res.data.result || res.data.explanation || res.data.message || JSON.stringify(res.data);
            
            await ctx.reply(`💻 *Code Explanation*\n\n${result}`);
            await ctx.react('✅');
        } catch (err) {
            console.error('[explaincode]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed to explain code: ${err.message}`);
        }
    }
};