import sharp from 'sharp';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'watermark',
    aliases: ['wm'],
    description: 'Add a diagonal watermark to an image',
    category: 'Tools',
    ownerOnly: false,
    usage: 'watermark <text> (reply to image)',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const text = args.join(' ').trim();

        if (!text) {
            return ctx.reply(`💧 *Watermark*\n\nReply to an image with \`${prefix}watermark <text>\`\nExample: \`${prefix}watermark © Queen Xavena\``);
        }

        const media = await ctx.getMedia();
        if (!media || !media.isImage) {
            return ctx.reply(`❌ Please reply to an image.`);
        }

        await ctx.react('💧');

        try {
            const meta = await sharp(media.buffer).metadata();
            const w = meta.width || 800;
            const h = meta.height || 800;
            const safe = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const fontSize = Math.max(28, Math.round(Math.min(w, h) / 18));

            // Tiled diagonal watermark — one line every ~200px
            const stepX = 360;
            const stepY = 160;
            let tiles = '';
            for (let y = -50; y < h + 200; y += stepY) {
                for (let x = -100; x < w + 200; x += stepX) {
                    tiles += `<text x="${x}" y="${y}" transform="rotate(-30 ${x} ${y})" font-family="Arial Black, Arial, sans-serif" font-size="${fontSize}" font-weight="900" fill="#ffffff" fill-opacity="0.35" stroke="#000000" stroke-opacity="0.5" stroke-width="2" paint-order="stroke">${safe}</text>`;
                }
            }

            const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">${tiles}</svg>`;
            const out = await sharp(media.buffer).composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 90 }).toBuffer();

            await sock.sendMessage(m.key.remoteJid, { image: out, caption: `💧 Watermarked` }, { quoted: m });
            await ctx.react('✅');
        } catch (err) {
            console.error('[watermark]', err.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed: ${err.message}`);
        }
    }
};