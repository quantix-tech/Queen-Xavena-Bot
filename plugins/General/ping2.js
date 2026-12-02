import os from 'os';
import { getPrefix, getBotName } from '../../lib/config.js';
import { sendInteractiveCard } from '../../lib/richCard.js';

export default {
    command: 'ping2',
    description: 'Test interactive HTML card',
    category: 'General',
    ownerOnly: false,
    usage: 'ping2',

    async execute(sock, m, args, ctx) {
        const ram = (os.totalmem() - os.freemem()) / (1024 * 1024);
        const uptime = process.uptime();
        const hours = Math.floor(uptime / 3600);
        const mins = Math.floor((uptime % 3600) / 60);

        // 1. Create an HTML string (this could be styled however you want)
        const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
            body { margin:0; background:#0b141a; font-family:Arial,sans-serif; color:#fff; padding:10px; }
            .card { border:2px solid #00e5ff; border-radius:16px; background:linear-gradient(145deg,#0a2e22,#123e2f 55%,#061812); padding:20px; text-align:center;}
            .title { color:#f1e3a2; font:bold 22px Arial Black; letter-spacing:1px; margin-bottom:15px;}
            .text { font-size:16px; margin-bottom:20px; color:#e8f4e5; }
            .stat { font-size:18px; font-weight:bold; color:#ffd166; margin-bottom:10px; }
        </style></head><body>
            <div class="card">
                <div class="title">⚡ SYSTEM PING</div>
                <div class="text">Bot is online and functioning.</div>
                <div class="stat">Uptime: ${hours}h ${mins}m</div>
                <div class="stat">RAM Usage: ${ram.toFixed(1)} MB</div>
                <div class="stat">Node: ${process.version}</div>
            </div>
        </body></html>`;

        // 2. Send the HTML card
        try {
            // You can send the raw HTML card (it won't have native buttons)
            // OR you can use sendInteractiveCard to attach buttons below it.
            
            // Let's send it as an Interactive Image Card so we have buttons
            // For that, we render the HTML to an image using sharp first.
            // BUT wait, your helper-html.js sends it as an HTML payload, not an image.
            
            // If you want buttons, you HAVE to use an Image + Buttons or HTML + Native Buttons.
            // Let's use the HTML payload. It doesn't support native buttons directly below it in Baileys standard.
            // So let's just send it as a raw HTML card.
            
            const { sendHtmlCard } = await import('../../lib/richCard.js');
            await sendHtmlCard(sock, m.key.remoteJid, html);
            
            // Optional: Send a second message with buttons
            await sendInteractiveCard(sock, m.key.remoteJid, {
                text: "Choose an action below:",
                title: "PING OPTIONS",
                buttons: [
                    { text: "🔄 Refresh", id: "ping2_refresh" },
                    { text: "❌ Close", id: "ping2_close" }
                ]
            }, m);

        } catch (e) {
            await ctx.reply(`❌ Ping2 failed: ${e.message}`);
        }
    }
};