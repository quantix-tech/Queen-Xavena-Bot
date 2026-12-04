import { getPrefix } from '../../lib/config.js';
import web2zip from 'web2zip';

export default {
    command: 'webscrape',
    aliases: ['webzip', 'scrapeweb'],
    description: 'Scrape a website frontend and send it as a ZIP file',
    category: 'Tools',
    ownerOnly: false,
    usage: 'webscrape <url> | webscrape (reply to a message with a URL)',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;

        // 1. Get the URL from args or quoted message
        let url = args[0];
        if (!url && ctx.quoted?.text) {
            url = ctx.quoted.text.trim();
        }

        if (!url || !/^https?:\/\//i.test(url)) {
            return ctx.reply(`🌐 *Website Scraper*\n\nUsage: \`${prefix}webscrape <url>\`\nExample: \`${prefix}webscrape https://example.com\``);
        }

        // 2. Start the animated progress message
        const statusMsg = await sock.sendMessage(jid, {
            text: `🌐 *WEBSITE SCRAPER*\n\n🔍 Analyzing *${url}*...\n\n⏳ Preparing...`
        }, { quoted: m });

        await ctx.react('🌐');

        // 3. Track progress from web2zip
        let currentStage = 'Analyzing';
        const progressStages = [
            '🔍 Analyzing page structure...',
            '📄 Downloading HTML...',
            '🎨 Fetching CSS assets...',
            '⚙️ Fetching JavaScript assets...',
            '🖼️ Downloading images...',
            '📦 Packaging into ZIP...'
        ];

        let stageIndex = 0;

        try {
            // 4. Run web2zip with progress callback
            const zipBuffer = await web2zip(url, {
                timeout: 30000,
                onProgress: async (data) => {
                    // Update the message as progress comes in
                    const msg = data.message || data.status || '';
                    if (msg && !msg.includes('ZIP written') && !msg.includes('finished')) {
                        try {
                            await sock.sendMessage(jid, {
                                text: `🌐 *WEBSITE SCRAPER*\n\n🔍 Scraping *${url}*...\n\n${msg}`,
                                edit: statusMsg.key
                            });
                        } catch (e) {}
                    }
                }
            });

            // 5. Simulate the final stages (web2zip doesn't always report every step)
            for (let i = stageIndex; i < progressStages.length; i++) {
                await new Promise(r => setTimeout(r, 600));
                try {
                    await sock.sendMessage(jid, {
                        text: `🌐 *WEBSITE SCRAPER*\n\n🔍 Scraping *${url}*...\n\n${progressStages[i]}`,
                        edit: statusMsg.key
                    });
                } catch (e) {}
            }

            // 6. Validate the buffer
            if (!zipBuffer || !Buffer.isBuffer(zipBuffer) || zipBuffer.length === 0) {
                throw new Error('ZIP generation produced an empty file.');
            }

            // 7. Edit the final success message
            await sock.sendMessage(jid, {
                text: `✅ *SCRAPE COMPLETE!*\n\n🌐 *Site:* ${url}\n📦 *File Size:* ${(zipBuffer.length / 1024).toFixed(2)} KB\n\n_Sending ZIP file below..._`,
                edit: statusMsg.key
            });

            // 8. Send the ZIP file
            const hostname = new URL(url).hostname.replace(/[^a-zA-Z0-9]/g, '_');
            await sock.sendMessage(jid, {
                document: zipBuffer,
                fileName: `${hostname}_offline.zip`,
                mimetype: 'application/zip',
                caption: `🌐 *Website:* ${url}\n📦 *Size:* ${(zipBuffer.length / 1024).toFixed(2)} KB\n\n> Scraped by Queen Xavena`
            }, { quoted: m });

            await ctx.react('✅');

        } catch (err) {
            console.error('[webscrape]', err);
            await ctx.react('❌');
            await sock.sendMessage(jid, {
                text: `❌ *Scrape Failed*\n\nCould not scrape *${url}*.\n\n_Error: ${err.message}_`,
                edit: statusMsg.key
            });
        }
    }
};