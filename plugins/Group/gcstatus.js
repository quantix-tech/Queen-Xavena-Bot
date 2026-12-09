import { getPrefix } from '../../lib/config.js';
import { buildLinkPreview } from '../../lib/linkPreview.js';
import { mergeStatusContextInfo, parseStatusColor } from '../../lib/status.js';

export default {
    command: 'gcstatus',
    aliases: ['groupstatus', 'statusgc'],
    description: 'Send a status update to a specific group (or current group)',
    category: 'Group',
    ownerOnly: true,
    usage: 'gcstatus <text> OR gcstatus <link/id> <text>',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const isGroupChat = m.key.remoteJid.endsWith('@g.us');

        let targetJid = null;
        let text = args.join(' ');
        let media = null;

        // ─── 1. DETERMINE TARGET GROUP ───
        if (args[0] && (args[0].includes('chat.whatsapp.com') || args[0].includes('@g.us'))) {
            const input = args[0];
            text = args.slice(1).join(' ');

            try {
                if (input.includes('chat.whatsapp.com')) {
                    const code = input.split('chat.whatsapp.com/')[1].split('?')[0];
                    const groupInfo = await sock.groupGetInviteInfo(code);
                    targetJid = groupInfo.id;
                } else {
                    targetJid = input;
                }
                await ctx.reply(`🎯 *Target Group Found:* ${targetJid.split('@')[0]}`);
            } catch (err) {
                return ctx.reply(`❌ *Error:* Invalid group link or the bot is not in that group.`);
            }
        } else {
            if (isGroupChat) {
                targetJid = m.key.remoteJid;
            } else {
                return ctx.reply(`❌ *Group Status*\n\nFrom a DM, you must provide the group link.\nExample: \`${prefix}gcstatus https://chat.whatsapp.com/xxxxx Hello everyone!\``);
            }
        }

        // ─── 2. EXTRACT MEDIA/TEXT ───
        if (ctx.quoted) {
            media = await ctx.getMedia();
            if (!text && ctx.quoted.text) {
                text = ctx.quoted.text;
            }
        }

        if (!text && !media) {
            return ctx.reply(`👥 *Group Status*\n\n*Usage:*\n1. In a group: \`${prefix}gcstatus <text>\`\n2. From DM: \`${prefix}gcstatus <group_link> <text>\`\n\n*Optional Ring Colors:* Add \`red\`, \`blue\`, \`pink\`, \`yellow\`, \`purple\` at the end.`);
        }

        // ─── 3. PARSE COLOR ───
        let ringColorOverride = null;
        if (text) {
            const parsed = parseStatusColor(text);
            if (parsed.color) {
                text = parsed.text;
                ringColorOverride = parsed.color;
            }
        }

        try {
            // ─── 4. BUILD CONTEXT & PREVIEW ───
            const contextInfo = mergeStatusContextInfo(null, ringColorOverride);

            let linkPreview = null;
            if (text) {
                const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+|[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?)/g;
                const urls = text.match(urlRegex);
                if (urls && urls.length > 0) {
                    linkPreview = await buildLinkPreview(urls[0]);
                }
            }

            // ─── 5. SEND TO TARGET GROUP ───
            if (media) {
                // Media (Image/Video/Audio) does NOT support background color
                if (media.isImage) {
                    await sock.sendMessage(targetJid, { image: media.buffer, caption: text, groupStatus: true, contextInfo });
                } else if (media.isVideo) {
                    await sock.sendMessage(targetJid, { video: media.buffer, caption: text, groupStatus: true, contextInfo });
                } else if (media.isAudio) {
                    // Audio status requires ptt: true AND backgroundColor to render on mobile
                    await sock.sendMessage(targetJid, { audio: media.buffer, mimetype: 'audio/mp4', ptt: true, groupStatus: true, contextInfo }, { backgroundColor: '#000000' });
                } else {
                    return ctx.reply('❌ Unsupported media type.');
                }
            } else {
                // Text status: backgroundColor MUST be in the options object
                const randomColor = getRandomStatusColor(); // Ensure this returns a hex string like '#0A5C36'
                
                const options = {
                    backgroundColor: randomColor // 👈 THE FIX: Passed in options, not payload
                };

                const payload = { 
                    text: text, 
                    groupStatus: true, 
                    contextInfo 
                };

                if (linkPreview) {
                    payload.linkPreview = linkPreview;
                }

                await sock.sendMessage(targetJid, payload, options);
            }

            await ctx.reply('✅ *Status uploaded successfully!*');

        } catch (err) {
            console.error('GCStatus error:', err);
            await ctx.reply(`❌ *Error*\n\nFailed to send group status.\n_Error: ${err.message}_`);
        }
    }
};

// Simple helper to get a random hex color
function getRandomStatusColor() {
    const colors = ['#0A5C36', '#0B4D71', '#4A154B', '#8B1C1C', '#34495E', '#1E1E1E', '#E53935', '#E91E8C', '#2196F3', '#F4C20D', '#9C27B0'];
    return colors[Math.floor(Math.random() * colors.length)];
}