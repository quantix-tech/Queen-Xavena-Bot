import { downloadMediaMessage } from '@itsliaaa/baileys';
import { execFile, spawn } from 'child_process';
import WebP from 'node-webpmux';
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import ffmpegPath from 'ffmpeg-static';
import { getPrefix } from '../../lib/config.js';

const FFMPEG = ffmpegPath;

// Stage 1: Try direct conversion from WebP file to MP4
const tryDirectConvert = (webpPath, mp4Path) =>
    new Promise((resolve, reject) => {
        execFile(FFMPEG, [
            '-y',
            '-i', webpPath,
            '-vf', "scale='trunc(iw/2)*2:trunc(ih/2)*2'",
            '-c:v', 'libx264',
            '-pix_fmt', 'yuv420p',
            '-movflags', 'faststart',
            '-preset', 'fast',
            '-crf', '28',
            '-an',
            mp4Path
        ], { timeout: 30000 }, (err, _stdout, stderr) => {
            if (err) reject(new Error((stderr || err.message).slice(-300)));
            else resolve();
        });
    });

// Stage 2: Extract raw frames and pipe them to ffmpeg (for when direct fails)
const tryRawVideoConvert = async (buf, mp4Path) => {
    await WebP.Image.initLib();
    const img = new WebP.Image();
    await img.load(buf);

    if (!img.hasAnim || !img.frames || img.frames.length === 0)
        throw new Error('Sticker has no animation frames.');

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
        const webpPath = path.join(tmpDir, `qx_stk_${uid}.webp`);
        const mp4Path = path.join(tmpDir, `qx_vid_${uid}.mp4`);

        try {
            // 1. Download the sticker
            const media = await ctx.getMedia();
            if (!media || !media.buffer) {
                return ctx.reply('❌ Failed to download the sticker. It may have expired.');
            }

            const buf = media.buffer;
            fs.writeFileSync(webpPath, buf);

            // 2. Stage 1: Direct conversion
            let stage1Worked = false;
            try {
                await tryDirectConvert(webpPath, mp4Path);
                if (fs.existsSync(mp4Path) && fs.statSync(mp4Path).size > 0) {
                    stage1Worked = true;
                }
            } catch (_) {}

            // 3. Stage 2: Raw frame fallback
            if (!stage1Worked) {
                if (fs.existsSync(mp4Path)) fs.unlinkSync(mp4Path);
                await tryRawVideoConvert(buf, mp4Path);
            }

            if (!fs.existsSync(mp4Path) || fs.statSync(mp4Path).size === 0) {
                await ctx.react('❌');
                return ctx.reply('❌ Conversion produced an empty file. Make sure the sticker is animated.');
            }

            // 4. Send the video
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
            try { if (fs.existsSync(webpPath)) fs.unlinkSync(webpPath); } catch (_) {}
            try { if (fs.existsSync(mp4Path)) fs.unlinkSync(mp4Path); } catch (_) {}
        }
    }
};