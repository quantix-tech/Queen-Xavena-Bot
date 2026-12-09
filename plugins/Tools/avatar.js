import sharp from 'sharp';
import axios from 'axios';
import crypto from 'crypto';
import { getPrefix } from '../../lib/config.js';
import { extractRawId } from '../../lib/utils.js';

const STYLES = {
    adventurer: '🧭 Adventurer',
    avataaars: '🎨 Cartoon',
    bottts: '🤖 Robot',
    identicon: '🔷 Identicon',
    initials: '🔤 Initials',
    lorelei: '🧜 Lorelei',
    micah: '🎭 Micah',
    miniavs: '👤 Mini',
    notionists: '📓 Notion',
    'open-peeps': '👥 Peeps',
    personas: '🧑 Persona',
    'pixel-art': '👾 Pixel',
    thumbs: '👍 Thumbs'
};

const DEFAULT_STYLE = 'adventurer';

// ─── 1. PROCEDURAL FALLBACK GENERATOR ───
async function generateFallbackAvatar(seed) {
    const hash = crypto.createHash('md5').update(seed).digest('hex');
    
    // Extract colors and shapes from the hash
    const color1 = `#${hash.slice(0, 6)}`;
    const color2 = `#${hash.slice(6, 12)}`;
    const color3 = `#${hash.slice(12, 18)}`;
    
    const pos1 = parseInt(hash.slice(18, 20), 16) % 300;
    const pos2 = parseInt(hash.slice(20, 22), 16) % 300;
    const pos3 = parseInt(hash.slice(22, 24), 16) % 300;
    const size1 = 100 + (parseInt(hash.slice(24, 26), 16) % 150);
    const size2 = 80 + (parseInt(hash.slice(26, 28), 16) % 180);
    
    const svg = `
    <svg width="400" height="400" xmlns="http://www.w3.org/2000/svg">
        <defs>
            <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#050505"/>
                <stop offset="100%" stop-color="#1a1a2e"/>
            </linearGradient>
            <filter id="glow">
                <feGaussianBlur stdDeviation="15" result="coloredBlur"/>
                <feMerge>
                    <feMergeNode in="coloredBlur"/>
                    <feMergeNode in="SourceGraphic"/>
                </feMerge>
            </filter>
        </defs>
        
        <rect width="400" height="400" fill="url(#bgGrad)" />
        
        <circle cx="${pos1}" cy="${pos2}" r="${size1}" fill="${color1}" opacity="0.6" filter="url(#glow)" />
        <polygon points="200,50 350,300 50,300" fill="${color2}" opacity="0.5" filter="url(#glow)" transform="rotate(${pos3} 200 200)" />
        <circle cx="${400 - pos1}" cy="${400 - pos2}" r="${size2}" fill="${color3}" opacity="0.7" />
        
        <text x="200" y="230" font-family="Arial, sans-serif" font-size="80" font-weight="bold" fill="#ffffff" text-anchor="middle" opacity="0.9" filter="url(#glow)">
            ${seed.slice(0, 2).toUpperCase()}
        </text>
    </svg>`;

    return await sharp(Buffer.from(svg)).png().toBuffer();
}

// ─── 2. FRAMING HELPER ───
async function applyFrame(imageBuffer) {
    // Round the avatar corners
    const rounded = await sharp(imageBuffer)
        .resize(400, 400, { fit: 'cover' })
        .composite([{
            input: Buffer.from('<svg><rect x="0" y="0" width="400" height="400" rx="80" ry="80"/></svg>'),
            blend: 'dest-in'
        }])
        .png()
        .toBuffer();

    // Add the neon gradient border
    return await sharp({
        create: { width: 460, height: 460, channels: 4, background: { r: 10, g: 10, b: 20, alpha: 1 } }
    })
    .composite([
        { 
            input: Buffer.from(`<svg width="460" height="460" xmlns="http://www.w3.org/2000/svg">
                <defs>
                    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#00e5ff"/>
                        <stop offset="100%" stop-color="#9c27b0"/>
                    </linearGradient>
                </defs>
                <rect x="5" y="5" width="450" height="450" rx="95" ry="95" fill="none" stroke="url(#g)" stroke-width="6"/>
            </svg>`),
            top: 0,
            left: 0
        },
        { input: rounded, top: 30, left: 30 }
    ])
    .png()
    .toBuffer();
}

export default {
    command: 'avatar',
    aliases: ['av', 'genavatar', 'dummypp'],
    description: 'Generate a random dummy avatar',
    category: 'Tools',
    ownerOnly: false,
    usage: 'avatar [style] [seed] | avatar @user',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;

        let seed = null;
        let style = DEFAULT_STYLE;
        let targetName = null;
        let usedFallback = false;

        // Handle tagging or replying to get a stable seed
        if (m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.length > 0) {
            const targetJid = m.message.extendedTextMessage.contextInfo.mentionedJid[0];
            seed = extractRawId(targetJid);
            targetName = seed;
        } else if (ctx.quoted) {
            seed = extractRawId(ctx.quoted.sender);
            targetName = seed;
        }

        // Handle .avatar list
        if (args[0]?.toLowerCase() === 'list' || args[0]?.toLowerCase() === 'styles') {
            let text = `🎨 *Avatar Styles*\n\n`;
            for (const [key, label] of Object.entries(STYLES)) {
                text += `▸ \`${key}\` — ${label}\n`;
            }
            text += `\n*Usage:* \`${prefix}avatar <style> [seed]\``;
            return ctx.reply(text);
        }

        // Parse style and seed from arguments
        if (args[0]) {
            const styleKey = args[0].toLowerCase();
            if (STYLES[styleKey]) {
                style = styleKey;
                if (args[1]) seed = args.slice(1).join(' ');
            } else {
                seed = args.join(' ');
            }
        }

        // Generate random seed if none provided
        if (!seed) {
            seed = crypto.randomBytes(8).toString('hex');
        }

      

        let rawBuffer = null;

        // ─── TRY DICEBEAR API ───
        try {
            const apiUrl = `https://api.dicebear.com/9.x/${style}/svg?seed=${encodeURIComponent(seed)}&size=400`;
            const res = await axios.get(apiUrl, { 
                responseType: 'arraybuffer',
                timeout: 7000,
                headers: { 'User-Agent': 'QueenXavena/1.0' }
            });

            if (res.status === 200 && res.data) {
                rawBuffer = Buffer.from(res.data);
            } else {
                throw new Error('Empty response from DiceBear');
            }
        } catch (err) {
            // ─── FALLBACK TO PROCEDURAL ───
            console.warn('[avatar] DiceBear failed, using procedural fallback:', err.message);
            usedFallback = true;
            rawBuffer = await generateFallbackAvatar(seed);
        }

        try {
            // Apply the border and round the corners
            const finalImage = await applyFrame(rawBuffer);

            // Send the final image
            const caption =
                `🎨 *Avatar Generated*\n\n` +
                `▸ *Style:* ${usedFallback ? 'Procedural Fallback' : STYLES[style]}\n` +
                `▸ *Seed:* \`${seed.length > 20 ? seed.slice(0, 20) + '...' : seed}\`\n` +
                (targetName ? `▸ *For:* ${targetName}\n` : '') +
                `\n_Use the same seed to regenerate this exact avatar._`;

            await sock.sendMessage(jid, {
                image: finalImage,
                caption
            }, { quoted: m });

        

        } catch (err) {
            console.error('[avatar] Processing error:', err);
        
            await ctx.reply(`❌ Failed to process avatar: ${err.message}`);
        }
    }
};