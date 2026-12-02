import { generateWAMessageFromContent, prepareWAMessageMedia, proto } from '@itsliaaa/baileys';
import crypto from 'crypto';
import sharp from 'sharp';

const safeJson = value => JSON.stringify(value).replace(/</g, '\\u003c');

// ─── HTML CARD SENDER (GenAI Rich Response) ───
export async function sendHtmlCard(sock, jid, html) {
    const msg = generateWAMessageFromContent(jid, {
        botForwardedMessage: {
            message: {
                richResponseMessage: {
                    messageType: 1,
                    unifiedResponse: {
                        data: Buffer.from(JSON.stringify({
                            __typename: 'GenAIUnifiedResponse',
                            response_id: crypto.randomUUID(),
                            sections: [{
                                __typename: 'GenAIUnifiedResponseSection',
                                view_model: {
                                    __typename: 'GenAISingleLayoutViewModel',
                                    primitive: {
                                        __typename: 'FOAHtmlPrimitiveDemoDONOTUSE',
                                        trusted_sources: [],
                                        payload: html.trim()
                                    }
                                }
                            }]
                        })).toString('base64')
                    },
                    contextInfo: {
                        isForwarded: true,
                        forwardOrigin: 4
                    }
                }
            }
        }
    }, { userJid: sock.user?.id });
    
    return sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
}

// ─── INTERACTIVE IMAGE CARD (with Native Buttons) ───
export async function sendInteractiveCard(sock, jid, { text, footer = 'QUEEN XAVENA', title = '', subtitle = '', image, buttons = [] }, quoted) {
    try {
        // 1. Prepare the image header
        const header = proto.Message.InteractiveMessage.Header.create({
            title: String(title),
            subtitle: String(subtitle),
            hasMediaAttachment: Boolean(image)
        });

        if (image) {
            // If image is a buffer, prepare it. If URL, Baileys can handle it natively usually, but let's be safe.
            let imgBuffer = image;
            if (typeof image === 'string') {
                const res = await fetch(image);
                imgBuffer = Buffer.from(await res.arrayBuffer());
            }
            const media = await prepareWAMessageMedia({ image: imgBuffer }, { upload: sock.waUploadToServer });
            header.imageMessage = media.imageMessage;
        }

        // 2. Format the native buttons
        const nativeButtons = buttons.map(btn => ({
            name: 'quick_reply',
            buttonParamsJson: safeJson({ display_text: String(btn.text), id: String(btn.id) })
        }));

        // 3. Build the interactive message
        const interactive = proto.Message.InteractiveMessage.create({
            header,
            body: proto.Message.InteractiveMessage.Body.create({ text: String(text) }),
            footer: proto.Message.InteractiveMessage.Footer.create({ text: String(footer) }),
            nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({ buttons: nativeButtons })
        });

        const msg = generateWAMessageFromContent(jid, { interactiveMessage: interactive }, { userJid: sock.user?.id, quoted });
        await sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
        return msg;
    } catch (err) {
        console.error('[sendInteractiveCard]', err);
        // Fallback to text
        await sock.sendMessage(jid, { text: `${title}\n${text}` }, { quoted });
    }
}