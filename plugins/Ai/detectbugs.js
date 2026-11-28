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

       

        try {
            const url = `https://prexzyapis.com/ai/detectbugs?code=${encodeURIComponent(code)}`;
            const res = await axios.get(url, { timeout: 30000 });
            
            const data = res.data;
            let result = '';

            // FIX: Check for the specific API structure
            if (data && data.status) {
                if (data.explanation) {
                    result += `📌 *${data.title || 'Bug Report'}*\n`;
                    result += `📝 *Language:* ${data.language || 'Unknown'}\n\n`;
                    result += `*Explanation:*\n${data.explanation}\n\n`;
                    if (data.fixedCode) {
                        result += `✅ *Fixed Code:*\n\`\`\`${data.language?.toLowerCase() || 'js'}\n${data.fixedCode}\n\`\`\``;
                    }
                } else {
                    result = JSON.stringify(data, null, 2);
                }
            } else {
                result = typeof data === 'string' ? data : (data.result || data.message || JSON.stringify(data));
            }
            
            await ctx.reply(`🐛 *Bug Report*\n\n${result}`);
         
        } catch (err) {
            console.error('[detectbugs]', err.message);
           
            await ctx.reply(`❌ Failed to analyze code: ${err.message}`);
        }
    }
};