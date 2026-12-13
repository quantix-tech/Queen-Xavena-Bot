import AdmZip from 'adm-zip';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getPrefix } from '../../lib/config.js';

export default {
    command: 'igprofile',
    aliases: [],
    description: 'Download posts from an Instagram profile as a ZIP',
    category: 'Downloader',
    ownerOnly: false,
    usage: 'igprofile <username or url>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        let input = args.join(' ').trim();

        if (!input) {
            return ctx.reply(`📸 *Instagram Profile Downloader*\n\nUsage: \`${prefix}igprofile <username or profile url>\``);
        }

        // ─── 1. EXTRACT USERNAME ───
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

        if (!/^[a-zA-Z0-9._]+$/.test(input)) {
            return ctx.reply('❌ Invalid username. Example: `igprofile nasa`');
        }

        await ctx.react('⏳');

        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-profile-'));
        const sessionId = process.env.INSTAGRAM_SESSIONID || process.env.IG_SESSIONID || '';

        try {
            // ─── 2. FETCH PROFILE ───
            const profileRes = await fetch(
                `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(input)}`,
                {
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
                        'X-IG-App-ID': '936619743392459',
                        ...(sessionId ? { 'Cookie': `sessionid=${sessionId}` } : {}),
                    },
                }
            );

            if (profileRes.status === 404) {
                await ctx.react('❌');
                return ctx.reply('❌ Profile not found. Check the username.');
            }

            if (!profileRes.ok) {
                throw new Error(`Instagram blocked request (HTTP ${profileRes.status}). Add INSTAGRAM_SESSIONID in .env and try again.`);
            }

            const profileJson = await profileRes.json();
            const user = profileJson?.data?.user;

            if (!user) throw new Error('Could not read profile data. Instagram may have changed its API.');

            if (user.is_private) {
                await ctx.react('🔒');
                return ctx.reply('🔒 This profile is private. I cannot download posts from private accounts.');
            }

            const username = user.username;
            const edges = user.edge_owner_to_timeline_media?.edges || [];

            if (edges.length === 0) {
                throw new Error('No posts found. Profile might be empty.');
            }

            await ctx.reply(`📸 *Downloading posts from @${username}...*\n\n_Found ${edges.length} posts. Downloading up to 20 to keep file size manageable._`);

            // ─── 3. DOWNLOAD POSTS (max 20) ───
            const maxPosts = 20;
            let downloaded = 0;

            for (const edge of edges.slice(0, maxPosts)) {
                const node = edge.node;
                try {
                    // carousel = take first item, video = video_url, image = display_url
                    let mediaUrl = node.video_url || node.display_url;
                    let ext = node.is_video ? 'mp4' : 'jpg';

                    if (node.edge_sidecar_to_children?.edges?.length) {
                        const first = node.edge_sidecar_to_children.edges[0].node;
                        mediaUrl = first.video_url || first.display_url;
                        ext = first.is_video ? 'mp4' : 'jpg';
                    }

                    if (!mediaUrl) continue;

                    const res = await fetch(mediaUrl, {
                        headers: { 'User-Agent': 'Mozilla/5.0' }
                    });
                    if (!res.ok) continue;

                    const buf = Buffer.from(await res.arrayBuffer());
                    const safeName = `${downloaded + 1}_${node.shortcode}.${ext}`;
                    fs.writeFileSync(path.join(tmpDir, safeName), buf);
                    downloaded++;

                    if (downloaded % 5 === 0) {
                        await ctx.reply(`📸 *Progress:* Downloaded ${downloaded} posts...`);
                    }
                } catch (postErr) {
                    console.error(`[igprofile] Failed ${node.shortcode}:`, postErr.message);
                }
            }

            if (downloaded === 0) {
                throw new Error('No posts could be downloaded. Instagram is blocking media downloads. Try adding INSTAGRAM_SESSIONID.');
            }

            await ctx.reply(`✅ *Download complete!* Zipping ${downloaded} posts...`);

            // ─── 4. ZIP (recursive - this fixes empty ZIP bug) ───
            const zip = new AdmZip();
            zip.addLocalFolder(tmpDir); // adds ALL files, not just top-level

            const zipBuffer = zip.toBuffer();
            const fileName = `${username}_posts.zip`;

            // WhatsApp limit ~ 100MB, warn if too big
            if (zipBuffer.length > 90 * 1024 * 1024) {
                throw new Error(`ZIP too big (${(zipBuffer.length / 1024 / 1024).toFixed(1)} MB). Try a profile with fewer posts.`);
            }

            // ─── 5. SEND ZIP ───
            await sock.sendMessage(m.key.remoteJid, {
                document: zipBuffer,
                fileName: fileName,
                mimetype: 'application/zip',
                caption: `📸 *Instagram Profile Download*\n\n👤 *User:* @${username}\n📦 *Posts Downloaded:* ${downloaded}\n📁 *Zip Size:* ${(zipBuffer.length / 1024 / 1024).toFixed(2)} MB`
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