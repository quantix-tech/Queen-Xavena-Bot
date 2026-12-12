import { Instaloader } from '@vicociv/instaloader';
import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'igprofile',
    aliases: ['igdl', 'instadl'],
    description: 'Download all posts from an Instagram profile as a ZIP',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'igprofile <username or url>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        let input = args.join(' ').trim();
        
        if (!input) {
            return ctx.reply(`📸 *Instagram Profile Downloader*\n\nUsage: \`${prefix}igprofile <username or profile url>\``);
        }

        // ─── 1. EXTRACT USERNAME FROM URL ───
        if (input.includes('instagram.com/')) {
            const parts = input.split('/');
            const idx = parts.indexOf('instagram.com');
            if (idx !== -1 && parts[idx + 1]) {
                input = parts[idx + 1];
            }
        }
        // Remove trailing slashes or query params
        input = input.split('?')[0].replace(/\/$/, '');

        await ctx.react('⏳');

        const L = new Instaloader({ quiet: true }); 
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-profile-'));

        try {
            // ─── 2. FETCH PROFILE ───
            const profile = await L.getProfile(input);
            
            if (profile.is_private) {
                await ctx.react('🔒');
                return ctx.reply('🔒 This profile is private. I cannot download posts from private accounts.');
            }

            await ctx.reply(`📸 *Downloading posts from @${profile.username}...*\n\n_This may take a while. I am downloading up to 50 posts to keep the file size manageable._`);

            // ─── 3. DOWNLOAD POSTS ───
            const maxPosts = 50; // Limit to 50 to avoid gigantic ZIP files
            let downloaded = 0;
            
            for await (const post of profile.getPosts()) {
                if (downloaded >= maxPosts) break;
                
                try {
                    await L.downloadPost(post, tmpDir);
                    downloaded++;
                    
                    if (downloaded % 5 === 0) {
                        await ctx.reply(`📸 *Progress:* Downloaded ${downloaded} posts...`);
                    }
                } catch (postErr) {
                    console.error(`[igprofile] Failed to download post ${post.shortcode}:`, postErr.message);
                }
            }

            if (downloaded === 0) {
                throw new Error('No posts could be downloaded. The profile might be empty or Instagram is blocking the request.');
            }

            await ctx.reply(`✅ *Download complete!* Zipping ${downloaded} posts...`);

            // ─── 4. ZIP THE FILES ───
            const zip = new AdmZip();
            const files = fs.readdirSync(tmpDir);
            
            for (const file of files) {
                const filePath = path.join(tmpDir, file);
                if (fs.statSync(filePath).isFile()) {
                    zip.addLocalFile(filePath);
                }
            }

            const zipBuffer = zip.toBuffer();
            const fileName = `${profile.username}_posts.zip`;

            // ─── 5. SEND THE ZIP ───
            await sock.sendMessage(m.key.remoteJid, {
                document: zipBuffer,
                fileName: fileName,
                mimetype: 'application/zip',
                caption: `📸 *Instagram Profile Download*\n\n👤 *User:* @${profile.username}\n📦 *Posts Downloaded:* ${downloaded}\n📁 *Zip Size:* ${(zipBuffer.length / 1024 / 1024).toFixed(2)} MB`
            }, { quoted: m });

            await ctx.react('✅');

        } catch (err) {
            console.error('[igprofile]', err);
            await ctx.react('❌');
            await ctx.reply(`❌ *Error:* ${err.message}`);
        } finally {
            // ─── 6. CLEANUP ───
            try {
                fs.rmSync(tmpDir, { recursive: true, force: true });
            } catch (e) {}
        }
    }
};