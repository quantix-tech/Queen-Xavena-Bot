import { getPrefix } from '../../lib/config.js';
import { buildLinkPreview } from '../../lib/linkPreview.js';
import { mergeStatusContextInfo, parseStatusColor } from '../../lib/status.js';

export default {
    command: 'spam',
    aliases: ['spambc', 'triplebc'],
    description: 'Send a group status to all groups 3 times',
    category: 'Group',
    ownerOnly: true,
    usage: 'spam <message> OR reply to media',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();

        let text = args.join(' ');
        if (!text && ctx.quoted && ctx.quoted.text) {
            text = ctx.quoted.text;
        }

        const media = ctx.quoted ? await ctx.getMedia() : null;

        if (!text && !media) {
            return ctx.reply(`🔁 *Spam Broadcast*\n\n*Usage:*\n1. \`${prefix}spam <message>\`\n2. Reply to a message/media with \`${prefix}spam\``);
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

        // 2. Send initial message and save its key for editing later
        const totalRounds = 3;
        const initialMsg = await ctx.reply(
            `🔁 *Spam Broadcast Initiated*\n\n` +
            `Sending status to *${groupIds.length}* groups, *${totalRounds} times*.\n\n` +
            `_Estimated time: ~${Math.ceil((groupIds.length * 5.5 * totalRounds) / 60)} minutes._\n\n` +
            `⏳ Starting Round 1/${totalRounds}...`
        );

        // 3. Build Link Preview (FIXED: same regex as gcstatus, no sock)
        let linkPreview = null;
        if (text) {
            const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+|[a-zA-Z0-9-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?)/g;
            const urls = text.match(urlRegex);
            if (urls && urls.length > 0) {
                try {
                    linkPreview = await buildLinkPreview(urls[0]);  // 👈 No sock
                } catch (e) {
                    console.log('[spam] Link preview failed, continuing without it:', e.message);
                }
            }
        }

        // 4. Run the background loop
        processSpam(sock, initialMsg, groupIds, groupNames, text, media, ringColorOverride, linkPreview, totalRounds);
    }
};

// ─── BACKGROUND WORKER ───
async function processSpam(sock, statusMsg, groupIds, groupNames, text, media, ringColorOverride, linkPreview, rounds) {
    const jid = statusMsg.key.remoteJid;
    let totalSuccess = 0;
    let totalFailed = 0;
    const failedGroups = [];

    for (let round = 1; round <= rounds; round++) {
        // Edit the status message for the new round
        try {
            await sock.sendMessage(jid, {
                text: `🔁 *Spam Broadcast in Progress*\n\n` +
                      `Round: *${round}/${rounds}*\n` +
                      `Sending to: *${groupIds.length}* groups...\n\n` +
                      `_Do not turn off the bot._`,
                edit: statusMsg.key
            });
        } catch (e) {}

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
                totalSuccess++;
            } catch (err) {
                totalFailed++;
                const gName = groupNames[groupId] || groupId.split('@')[0];

                if (!failedGroups.includes(gName)) {
                    failedGroups.push(gName);
                }
                console.error(`[spam] Round ${round} failed for ${gName}:`, err.message);
            }

            // 4 to 7 second delay per group
            if (i < groupIds.length - 1) {
                const delay = Math.floor(Math.random() * 3000) + 4000;
                await new Promise(r => setTimeout(r, delay));
            }
        }

        // 30-Second Cooldown between rounds
        if (round < rounds) {
            try {
                await sock.sendMessage(jid, {
                    text: `⏳ *Spam Broadcast Cooldown*\n\n` +
                          `Round *${round}/${rounds}* complete.\n` +
                          `Cooling down for 30 seconds before Round ${round + 1}...`,
                    edit: statusMsg.key
                });
            } catch (e) {}

            await new Promise(r => setTimeout(r, 30000));
        }
    }

    // ─── FINAL REPORT (Sent as a NEW message) ───
    let report = `✅ *Spam Broadcast Complete!*\n\n`;
    report += `*Rounds:* ${rounds}\n`;
    report += `*Total Sent:* ${totalSuccess}\n`;
    report += `*Total Failed:* ${totalFailed}\n`;
    report += `*Unique Groups:* ${groupIds.length}`;

    if (failedGroups.length > 0) {
        report += `\n\n❌ *Groups with Failures:*\n`;
        const displayLimit = 30;
        const displayFails = failedGroups.slice(0, displayLimit);

        displayFails.forEach((name, index) => {
            report += `${index + 1}. ${name}\n`;
        });

        if (failedGroups.length > displayLimit) {
            report += `\n_...and ${failedGroups.length - displayLimit} more groups._`;
        }
    }

    try {
        // Sent WITHOUT edit property, creating a new message
        await sock.sendMessage(jid, { text: report });
    } catch (e) {
        console.error('[spam] Failed to send final report:', e.message);
    }
}

function getRandomStatusColor() {
    const colors = ['#0A5C36', '#0B4D71', '#4A154B', '#8B1C1C', '#34495E', '#1E1E1E', '#E53935', '#E91E8C', '#2196F3', '#F4C20D', '#9C27B0'];
    return colors[Math.floor(Math.random() * colors.length)];
}