import axios from 'axios';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'weather',
    aliases: ['wthr'],
    description: 'Get live weather for any city',
    category: 'Tools',
    ownerOnly: false,
    usage: 'weather <city>',

    async execute(sock, m, args, ctx) {
        const city = args.join(' ');
        if (!city) return ctx.reply(`🌤️ *Weather*\n\nUsage: \`${getPrefix()}weather Lagos\``);

        await ctx.react('🌤️');
        try {
            const res = await axios.get(`https://wttr.in/${encodeURIComponent(city)}?format=j1`, { timeout: 10000 });
            const data = res.data;
            const c = data.current_condition[0];
            const area = data.nearest_area[0];

            const text =
                `🌍 *Weather Report*\n\n` +
                `📍 *Location:* ${area.areaName[0].value}, ${area.country[0].value}\n` +
                `🌡️ *Temp:* ${c.temp_C}°C / ${c.temp_F}°F\n` +
                `🤔 *Feels like:* ${c.FeelsLikeC}°C\n` +
                `☁️ *Condition:* ${c.weatherDesc[0].value}\n` +
                `💧 *Humidity:* ${c.humidity}%\n` +
                `💨 *Wind:* ${c.windspeedKmph} km/h\n` +
                `👁️ *Visibility:* ${c.visibility} km`;

            await ctx.reply(text);
        } catch (e) {
            await ctx.reply(`❌ Could not find weather for "${city}".`);
        }
    }
};