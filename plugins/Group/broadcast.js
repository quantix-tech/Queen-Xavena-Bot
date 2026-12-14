import { getPrefix } from '../../lib/config.js';
import { buildLinkPreview } from '../../lib/linkPreview.js';
import { mergeStatusContextInfo, parseStatusColor } from '../../lib/status.js';

export default {
    command: 'broadcast',
    aliases: ['bc'],
    description: 'Send a group status to all groups',
    category: 'Group',
    ownerOnly: true,
    usage: 'broadcast <message> OR reply to media',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();

        let text = args.join(' ');
        if (!text && ctx.quoted && ctx.quoted.text) {
            text = ctx.quoted.text;
        }

        const media = ctx.quoted ? await ctx.getMedia() : null;

        if (!text && !media) {
            return ctx.reply(`📢 *Broadcast Status*\n\n*Usage:*\n1. \`${prefix}broadcast <message>\`\n2. Reply to a message/media with \`${prefix}broadcast\``);
        }

        let ringColorOverride = null;
        if (text) {
            const parsed = parseStatusColor(text);
            if (parsed.color) {
                text = parsed.text;
                ringColorOverride = parsed.color;
            }
        }

        // 1. Fetch groups
        let groupIds = [];
        let groupNames = {};
        try {
            const groups = await sock.groupFetchAllParticipating();
            groupIds = Object.keys(groups);

            for (const id of groupIds) {
                groupNames[id] = groups[id]?.subject || id.split('@')[0];
            }
        } catch (e) {
            return ctx.reply('❌ Failed to fetch groups.');
        }

        if (groupIds.length === 0) {
            return ctx.reply('❌ The bot is not in any groups.');
        }

        // 2. Reply immediately (Non-blocking)
        await ctx.reply(`🚀 *Broadcast Initiated*\n\nSending status to *${groupIds.length}* groups in the background.\n\n_Estimated time: ~${Math.ceil((groupIds.length * 5.5) / 60)} minutes. You will get a final report when done._`);

        // 3. Build Link Preview (FIXED: same regex as gcstatus, no sock)
        let linkPreview = null;
        if (text) {
            const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+|[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?)/g;
            const urls = text.match(urlRegex);
            if (urls && urls.length > 0) {
                try {
                    linkPreview = await buildLinkPreview(urls[0]);  // 👈 No sock arg
                } catch (e) {
                    console.log('[broadcast] Link preview failed, continuing without it:', e.message);
                }
            }
        }

        // 4. Run the background loop
        processBroadcast(sock, m.key.remoteJid, groupIds, groupNames, text, media, ringColorOverride, linkPreview);
    }
};

// ─── BACKGROUND WORKER ───
async function processBroadcast(sock, logJid, groupIds, groupNames, text, media, ringColorOverride, linkPreview) {
    let success = 0;
    let failed = 0;
    const failedGroups = [];

    for (let i = 0; i < groupIds.length; i++) {
        const groupId = groupIds[i];
        try {
            const contextInfo = mergeStatusContextInfo(null, ringColorOverride);

            if (media && media.isImage) {
                await sock.sendMessage(groupId, { image: media.buffer, caption: text || '', groupStatus: true, contextInfo });
            } else if (media && media.isVideo) {
                await sock.sendMessage(groupId, { video: media.buffer, caption: text || '', groupStatus: true, contextInfo });
            } else if (media && media.isAudio) {
                await sock.sendMessage(groupId, { audio: media.buffer, mimetype: 'audio/mp4', ptt: true, groupStatus: true, contextInfo }, { backgroundColor: '#000000' });
            } else {
                const randomColor = getRandomStatusColor();
                const options = { backgroundColor: randomColor };
                const payload = { text: text, groupStatus: true, contextInfo };
                if (linkPreview) payload.linkPreview = linkPreview;

                await sock.sendMessage(groupId, payload, options);
            }
            success++;
        } catch (err) {
            failed++;
            const gName = groupNames[groupId] || groupId.split('@')[0];
            failedGroups.push(gName);
            console.error(`[broadcast] Failed for ${gName} (${groupId}):`, err.message);
        }

        if (i < groupIds.length - 1) {
            const delay = Math.floor(Math.random() * 3000) + 4000; 
            await new Promise(r => setTimeout(r, delay));
        }
    }

    // ─── FINAL REPORT ───
    let report = `✅ *Broadcast Complete!*\n\n`;
    report += `*Success:* ${success}\n`;
    report += `*Failed:* ${failed}\n`;
    report += `*Total Groups:* ${groupIds.length}`;

    if (failedGroups.length > 0) {
        report += `\n\n❌ *Failed Groups:*\n`;
        const displayLimit = 30;
        const displayFails = failedGroups.slice(0, displayLimit);

        displayFails.forEach((name, index) => {
            report += `${index + 1}. ${name}\n`;
        });

        if (failedGroups.length > displayLimit) {
            report += `\n_...and ${failedGroups.length - displayLimit} more failed groups._`;
        }
    }

    try {
        await sock.sendMessage(logJid, { text: report });
    } catch (e) {
        console.error('[broadcast] Failed to send final report:', e.message);
    }
}

function getRandomStatusColor() {
    const colors = ['#0A5C36', '#0B4D71', '#4A154B', '#8B1C1C', '#34495E', '#1E1E1E', '#E53935', '#E91E8C', '#2196F3', '#F4C20D', '#9C27B0'];
    return colors[Math.floor(Math.random() * colors.length)];
}