import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'askgpt',
    aliases: ['gpt5', 'gpt'],
    description: 'Ask GPT-5 a question (supports web search)',
    category: 'AI',
    ownerOnly: false,
    usage: 'askgpt <prompt>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const prompt = args.join(' ');

        if (!prompt) {
            return ctx.reply(`🤖 *GPT-5 AI*\n\nUsage: \`${prefix}askgpt <prompt>\``);
        }

       

        try {
            // You can change state or web_search here if needed
            // Example: &web_search=true
            const url = `https://prexzyapis.com/ai/askgpt5?prompt=${encodeURIComponent(prompt)}&state=default&web_search=false`;
            
            const res = await axios.get(url, { timeout: 45000 });
            
            const result = res.data.result || res.data.response || res.data.answer || res.data.message || JSON.stringify(res.data);
            
            await ctx.reply(`🤖 *GPT-5 Response*\n\n${result}`);
        
        } catch (err) {
            console.error('[askgpt]', err.message);
          
            await ctx.reply(`❌ GPT-5 failed: ${err.message}`);
        }
    }
};