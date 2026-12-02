import WebP from 'node-webpmux';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import ffmpegPath from 'ffmpeg-static';
import { getPrefix } from '../../lib/config.js';

const FFMPEG = ffmpegPath;

// Extract raw frames and pipe them to ffmpeg (bypasses broken WebP decoder)
const convertAnimatedSticker = async (buf, mp4Path) => {
    await WebP.Image.initLib();
    const img = new WebP.Image();
    await img.load(buf);

    if (!img.hasAnim || !img.frames || img.frames.length === 0)
        throw new Error('Sticker has no animation frames. It might be a static sticker.');

    const frameCount = img.frames.length;
    const width = img.width;
    const height = img.height;
    const avgDelay = img.frames.reduce((s, f) => s + (f.delay || 100), 0) / frameCount;
    const fps = Math.min(Math.max(Math.round(1000 / avgDelay), 1), 30);

    return new Promise(async (resolve, reject) => {
        const proc = spawn(FFMPEG, [
            '-y',
            '-f', 'rawvideo',
            '-vcodec', 'rawvideo',
            '-s', `${width}x${height}`,
            '-pix_fmt', 'rgba',
            '-r', String(fps),
            '-i', 'pipe:0',
            '-vf', "scale='trunc(iw/2)*2:trunc(ih/2)*2'",
            '-c:v', 'libx264',
            '-pix_fmt', 'yuv420p',
            '-movflags', 'faststart',
            '-preset', 'fast',
            '-crf', '28',
            '-an',
            mp4Path
        ]);

        let stderrBuf = '';
        proc.stderr.on('data', d => { stderrBuf += d.toString(); });
        proc.on('error', reject);
        proc.on('close', code => {
            if (code === 0) resolve();
            else reject(new Error(`ffmpeg (rawvideo) exited ${code}: ${stderrBuf.slice(-200)}`));
        });

        try {
            for (let i = 0; i < frameCount; i++) {
                const rgba = await img.getFrameData(i);
                await new Promise((res, rej) => {
                    const ok = proc.stdin.write(rgba);
                    if (ok) return res();
                    proc.stdin.once('drain', res);
                    proc.stdin.once('error', rej);
                });
            }
            proc.stdin.end();
        } catch (e) {
            proc.kill();
            reject(e);
        }
    });
};

export default {
    command: 'tovid',
    aliases: ['tovideo', 'stickertovid'],
    description: 'Convert an animated sticker to an MP4 video',
    category: 'Sticker',
    ownerOnly: false,
    usage: 'tovid (reply to an animated sticker)',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();

        if (!ctx.quoted || (ctx.quoted.type !== 'stickerMessage' && m.message?.stickerMessage === undefined)) {
            return ctx.reply(`🎬 *Sticker to Video*\n\nReply to an *animated sticker* with \`${prefix}tovid\` to convert it to an MP4.`);
        }

        await ctx.react('🎬');

        const uid = crypto.randomBytes(4).toString('hex');
        const tmpDir = os.tmpdir();
        const mp4Path = path.join(tmpDir, `qxvid_${uid}.mp4`);

        try {
            // 1. Download the sticker
            const media = await ctx.getMedia();
            if (!media || !media.buffer) {
                return ctx.reply('❌ Failed to download the sticker. It may have expired.');
            }

            const buf = media.buffer;

            // 2. Always use the raw frame pipeline
            await convertAnimatedSticker(buf, mp4Path);

            if (!fs.existsSync(mp4Path) || fs.statSync(mp4Path).size === 0) {
                await ctx.react('❌');
                return ctx.reply('❌ Conversion produced an empty file.');
            }

            // 3. Send the video
            const vidBuf = fs.readFileSync(mp4Path);
            await sock.sendMessage(m.key.remoteJid, {
                video: vidBuf,
                mimetype: 'video/mp4',
                caption: '🎬 *Converted to MP4*'
            }, { quoted: m });

            await ctx.react('✅');

        } catch (e) {
            console.error('[tovid]', e.message);
            await ctx.react('❌');
            await ctx.reply(`❌ Conversion failed: ${e.message.slice(0, 200)}`);
        } finally {
            try { if (fs.existsSync(mp4Path)) fs.unlinkSync(mp4Path); } catch (_) {}
        }
    }
};