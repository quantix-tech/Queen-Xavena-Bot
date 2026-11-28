import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'deepseek',
    aliases: ['ds'],
    description: 'Chat with DeepSeek V4 Flash',
    category: 'AI',
    ownerOnly: false,
    usage: 'deepseek <prompt>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const prompt = args.join(' ');

        if (!prompt) {
            return ctx.reply(`🧠 *DeepSeek AI*\n\nUsage: \`${prefix}deepseek <your question or prompt>\``);
        }

       

        try {
            const url = `https://prexzyapis.com/ai/deepseek-v4-flash?text=${encodeURIComponent(prompt)}`;
            const res = await axios.get(url, { timeout: 30000 });
            
            const result = res.data.result || res.data.response || res.data.message || JSON.stringify(res.data);
            
            await ctx.reply(`🧠 *DeepSeek V4 Flash*\n\n${result}`);
        
        } catch (err) {
            console.error('[deepseek]', err.message);
          
            await ctx.reply(`❌ DeepSeek failed: ${err.message}`);
        }
    }
};