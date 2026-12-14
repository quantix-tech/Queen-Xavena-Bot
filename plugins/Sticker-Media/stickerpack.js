import { search } from 'pinterest-media-downloader';
import sharp from 'sharp';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'stickerpack',
    description: 'Search Pinterest and create a sticker pack',
    category: 'Sticker',
    ownerOnly: false,
    usage: 'stickerpack <search term>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const query = args.join(' ');

        if (!query) {
            return ctx.reply(`📦 *Sticker Pack*\n\nUsage: \`${prefix}stickerpack <name>\`\nExample: \`${prefix}stickerpack rema\``);
        }

        // 1. Send the single status message that will be edited
        const statusMsg = await ctx.reply(`🔍 *Searching Pinterest for:* ${query}...`);

        const editStatus = async (text) => {
            try {
                await sock.sendMessage(jid, { text, edit: statusMsg.key });
            } catch (e) {
                // If edit fails, fallback to a normal reply (should rarely happen)
                await ctx.reply(text);
            }
        };

        const tempDir = path.join(os.tmpdir(), `xavena_pack_${Date.now()}`);
        fs.mkdirSync(tempDir, { recursive: true });

        try {
            // 2. Search Pinterest
            const searchResult = await search(query, { limit: 30 });
            const pins = searchResult.pins;

            if (!pins || pins.length === 0) {
                throw new Error('No Pinterest images found.');
            }

            const imagesToProcess = pins.slice(0, 30);

            // 3. Edit status to processing
            await editStatus(`⏳ *Processing ${imagesToProcess.length} images...*`);

            const stickerPaths = [];

            for (let i = 0; i < imagesToProcess.length; i++) {
                const pin = imagesToProcess[i];
                const imgUrl = pin.images?.original;

                if (!imgUrl) continue;

                try {
                    const imgBuffer = await axios.get(imgUrl, { responseType: 'arraybuffer', timeout: 15000 }).then(r => r.data);

                    const webpBuffer = await sharp(Buffer.from(imgBuffer))
                        .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
                        .webp({ quality: 80 })
                        .toBuffer();

                    const filePath = path.join(tempDir, `sticker_${i}.webp`);
                    fs.writeFileSync(filePath, webpBuffer);
                    stickerPaths.push(filePath);

                } catch (err) {
                    console.error(`Failed to process image ${i}:`, err.message);
                }
            }

            if (stickerPaths.length === 0) {
                throw new Error('Could not process any images into stickers.');
            }

            // 4. Edit status to sending
            await editStatus(`📦 *Sending Sticker Pack with ${stickerPaths.length} stickers...*`);

            // 5. Send the sticker pack as a new message
            const coverPath = stickerPaths[0];
            const stickersArray = stickerPaths.map(p => ({ data: { url: p } }));

            await sock.sendMessage(jid, {
                cover: { url: coverPath },
                stickers: stickersArray,
                name: 'Queen Xavena',
                publisher: 'Lord Xaven',
                description: `Pack of ${stickerPaths.length} stickers for "${query}"`
            }, { quoted: m });

            // 6. Optionally edit status to "done" (or leave it as "Sending...")
            await editStatus(`✅ *Sticker pack sent!* (${stickerPaths.length} stickers)`);

        } catch (err) {
            console.error('Stickerpack error:', err);
            await editStatus(`❌ *Failed to create sticker pack.*\n_Error: ${err.message}_`);
        } finally {
            // Clean up temporary files
            try {
                fs.rmSync(tempDir, { recursive: true, force: true });
            } catch (e) {}
        }
    }
};