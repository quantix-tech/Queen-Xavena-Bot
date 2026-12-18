import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default {
    command: 'restart',
    description: 'Restart the bot process',
    category: 'Owner',
    ownerOnly: true,
    usage: 'restart',

    async execute(sock, m, args, ctx) {
        await ctx.reply('🔄 *Restarting Bot...*\n\nPlease wait a few seconds.');

        // Write chat JID to restart.txt — index.js reads this on next boot
        // and sends the confirmation message after the connection is back
        // (same mechanism as the .update command).
        try {
            const restartFlag = path.join(__dirname, '..', '..', 'restart.txt');
            fs.writeFileSync(restartFlag, m.key.remoteJid);
            console.log(`[restart] Queued post-restart notification for ${m.key.remoteJid}`);
        } catch (e) {
            console.error('[restart] Failed to write restart.txt:', e.message);
        }

        // Wait 1.5s so the "Restarting..." message delivers before exit
        setTimeout(() => {
            console.log('[restart] Process exiting for restart...');
            process.exit(0);
        }, 1500);
    }
};