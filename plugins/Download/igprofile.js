import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { getPrefix } from '../../lib/config.js';

const execFileAsync = promisify(execFile);

export default {
    command: 'igprofile',
    aliases: [],
    description: 'Download posts from an Instagram profile as a ZIP (no sessionid)',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'igprofile <username or url>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        let input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`📸 *Instagram Profile Downloader*\n\nUsage: \`${prefix}igprofile <username or profile url>\``);
        }

        // Extract username
        if (input.includes('instagram.com/')) {
            try {
                const url = new URL(input.startsWith('http') ? input : `https://${input}`);
                input = url.pathname.split('/').filter(Boolean)[0] || input;
            } catch {
                const parts = input.split('/');
                const idx = parts.indexOf('instagram.com');
                if (idx !== -1 && parts[idx + 1]) input = parts[idx + 1];
            }
        }
        input = input.split('?')[0].replace(/\/$/, '').replace('@', '').trim();

        await ctx.react('⏳');
        await ctx.reply(`📸 *Downloading posts from @${input}...*\n\n_No login needed. This fit take 1-2 mins._`);

        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-profile-'));

        try {
            const profileUrl = `https://www.instagram.com/${input}/`;

            // ─── yt-dlp: get list of posts (no login) ───
            // --flat-playlist = only list, no download yet
            // --dump-json = get metadata for each post
            let stdout;
            try {
                ({ stdout } = await execFileAsync('yt-dlp', [
                    '--flat-playlist',
                    '--dump-json',
                    '--playlist-end', '20', // only first 20
                    '--no-warnings',
                    '--socket-timeout', '30',
                    profileUrl
                ], { maxBuffer: 1024 * 1024 * 20 }));
            } catch (e) {
                // yt-dlp returns error if profile private / not found / rate limited
                if (e.stdout) stdout = e.stdout;
                else throw new Error('Instagram blocked yt-dlp too (429). Wait 1hr and try again, or use small profile first.');
            }

            const lines = stdout.trim().split('\n').filter(Boolean);
            if (!lines.length) throw new Error('No posts found. Profile fit be private or empty.');

            let downloaded = 0;

            for (const line of lines) {
                try {
                    const info = JSON.parse(line);
                    const postUrl = info.url || info.webpage_url || `https://www.instagram.com/p/${info.id}/`;
                    const shortcode = info.id || `post_${downloaded + 1}`;

                    // Download this single post with yt-dlp
                    await execFileAsync('yt-dlp', [
                        '-o', path.join(tmpDir, `${downloaded + 1}_${shortcode}.%(ext)s`),
                        '--no-playlist',
                        '--no-warnings',
                        '--socket-timeout', '30',
                        postUrl
                    ], { maxBuffer: 1024 * 1024 * 20 });

                    downloaded++;
                    if (downloaded % 5 === 0) {
                        await ctx.reply(`📸 *Progress:* ${downloaded} downloaded...`);
                    }
                } catch (e) {
                    console.log('[igprofile] skip post:', e.message);
                }
            }

            if (downloaded === 0) throw new Error('No post fit download. Instagram fit don rate-limit your IP. Wait small.');

            await ctx.reply(`✅ *Download complete!* Zipping ${downloaded} posts...`);

            const zip = new AdmZip();
            zip.addLocalFolder(tmpDir);
            const zipBuffer = zip.toBuffer();

            await sock.sendMessage(m.key.remoteJid, {
                document: zipBuffer,
                fileName: `${input}_posts.zip`,
                mimetype: 'application/zip',
                caption: `📸 *Instagram Profile Download*\n\n👤 *User:* @${input}\n📦 *Posts:* ${downloaded}\n📁 *Size:* ${(zipBuffer.length / 1024 / 1024).toFixed(2)} MB`
            }, { quoted: m });

            await ctx.react('✅');

        } catch (err) {
            console.error('[igprofile]', err);
            await ctx.react('❌');
            await ctx.reply(`❌ *Error:* ${err.message}`);
        } finally {
            try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
        }
    }
};