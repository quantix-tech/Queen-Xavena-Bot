import { createRequire } from 'module';
import { getBotName, getPrefix } from '../../lib/config.js';

const require = createRequire(import.meta.url);

// Load wa-sticker-formatter as raw CJS — bypasses Node's named-export detection
let wsf;
try {
    wsf = require('wa-sticker-formatter');
} catch (err) {
    console.error('[sticker] Failed to load wa-sticker-formatter:', err.message);
    wsf = null;
}

// wa-sticker-formatter exposes: Sticker (class), createSticker, StickerTypes
const StickerCtor = wsf?.Sticker || wsf?.default?.Sticker || wsf?.default;
const StickerTypesEnum = wsf?.StickerTypes || wsf?.default?.StickerTypes;

export default {
    command: 'sticker',
    aliases: ['s', 'stiker'],
    description: 'Convert an image or video to a sticker',
    category: 'Sticker',
    ownerOnly: false,
    usage: 'sticker (reply to media)',

    async execute(sock, m, args, ctx) {
        await ctx.react('⏳');

        const media = await ctx.getMedia();

        if (!media) {
            await ctx.react('❌');
            const prefix = getPrefix();
            return ctx.reply(`❌ *Sticker*\n\nReply to an image, video, or GIF with \`${prefix}sticker\`.`);
        }

        if (!media.isImage && !media.isVideo) {
            await ctx.react('❌');
            return ctx.reply('❌ Only images and videos can be converted to stickers.');
        }

        if (!StickerCtor || typeof StickerCtor !== 'function') {
            await ctx.react('❌');
            return ctx.reply(
                `❌ *Sticker library not available*\n\n` +
                `*Diagnostic:*\n` +
                `▸ wsf loaded: ${!!wsf}\n` +
                `▸ wsf keys: ${wsf ? Object.keys(wsf).join(', ') || '(none)' : 'n/a'}\n` +
                `▸ Sticker type: ${typeof StickerCtor}\n\n` +
                `Run on the panel:\n\`node -e "const w=require('wa-sticker-formatter');console.log(w)"\``
            );
        }

        try {
            const packName = getBotName();
            const authorName = 'Lord Xaven';

            const sticker = new StickerCtor(media.buffer, {
                pack: packName,
                author: authorName,
                type: StickerTypesEnum?.FULL || 'full',
                quality: 70,
                background: '#00000000'
            });

            const buffer = await sticker.toBuffer();

            await sock.sendMessage(m.key.remoteJid, { sticker: buffer }, { quoted: m });
            await ctx.react('✅');
        } catch (err) {
            console.error('Sticker error:', err);
            await ctx.react('❌');
            await ctx.reply(`❌ Failed to create sticker.\n_Error: ${err.message}_`);
        }
    }
};