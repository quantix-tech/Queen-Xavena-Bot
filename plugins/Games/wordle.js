import { getPrefix } from '../../lib/config.js';
import { extractRawId } from '../../lib/utils.js';
import crypto from 'crypto';

const WORDS = [
    'apple','bread','chair','table','house','mouse','phone','light','night','right',
    'sight','might','fight','water','river','ocean','beach','cloud','storm','smile',
    'laugh','dance','party','happy','world','peace','dream','sword','magic','tiger',
    'zebra','panda','koala','snake','eagle','shark','whale','horse','sheep','camel',
    'bunny','kitty','puppy','angry','tired','funny','crazy','silly','smart','brave',
    'loyal','quiet','plain','sweet','spicy','salty','fresh','clean','dirty','young',
    'mango','lemon','melon','grape','peach'
];

const MAX_ATTEMPTS = 6;
const GAMES = new Map(); // jid -> { word, guesses: [], startedAt }

function pickWord() {
    return WORDS[crypto.randomInt(0, WORDS.length)];
}

function feedback(guess, answer) {
    const out = new Array(5).fill('⬛');
    const used = new Array(5).fill(false);
    for (let i = 0; i < 5; i++) {
        if (guess[i] === answer[i]) { out[i] = '🟩'; used[i] = true; }
    }
    for (let i = 0; i < 5; i++) {
        if (out[i] === '🟩') continue;
        for (let j = 0; j < 5; j++) {
            if (!used[j] && answer[j] === guess[i]) { out[i] = '🟨'; used[j] = true; break; }
        }
    }
    return out.join('');
}

function renderBoard(game) {
    let text = `🟩 Wordle\n\n`;
    game.guesses.forEach((g, i) => {
        text += `${i + 1}. ${feedback(g, game.word)}  *${g.toUpperCase()}*\n`;
    });
    for (let i = game.guesses.length; i < MAX_ATTEMPTS; i++) {
        text += `${i + 1}. ⬜⬜⬜⬜⬜\n`;
    }
    text += `\n_Attempts: ${game.guesses.length}/${MAX_ATTEMPTS}_`;
    return text;
}

export default {
    command: 'wordle',
    aliases: ['word'],
    description: 'Play a 5-letter word guessing game',
    category: 'Games',
    ownerOnly: false,
    usage: 'wordle start | wordle <word> | wordle stop',

    async execute(sock, m, args, ctx) {
        const prefix = getPrefix();
        const jid = m.key.remoteJid;
        const senderId = extractRawId(m.key.participant || m.key.remoteJid);
        const sub = args[0]?.toLowerCase();

        if (!sub || sub === 'start') {
            const game = { word: pickWord(), guesses: [], startedAt: Date.now() };
            GAMES.set(`${jid}:${senderId}`, game);
            return ctx.reply(`🎯 *Wordle Started!*\n\nGuess a 5-letter word. You have ${MAX_ATTEMPTS} attempts.\n\n\`${prefix}wordle <word>\`\n\n${renderBoard(game)}`);
        }

        if (sub === 'stop' || sub === 'quit') {
            const key = `${jid}:${senderId}`;
            if (!GAMES.has(key)) return ctx.reply('❌ No active game.');
            const game = GAMES.get(key);
            GAMES.delete(key);
            return ctx.reply(`🛑 *Wordle Stopped*\n\nThe word was *${game.word.toUpperCase()}*.`);
        }

        const key = `${jid}:${senderId}`;
        const game = GAMES.get(key);
        if (!game) return ctx.reply(`❌ No active game.\n\nStart one with \`${prefix}wordle start\`.`);

        const guess = sub;
        if (!/^[a-z]{5}$/.test(guess)) {
            return ctx.reply('❌ Please guess a valid 5-letter word.');
        }
        if (game.guesses.includes(guess)) {
            return ctx.reply('⚠️ You already guessed that word.');
        }

        game.guesses.push(guess);
        const fb = feedback(guess, game.word);

        if (guess === game.word) {
            GAMES.delete(key);
            return ctx.reply(`🎉 *YOU WON!*\n\nYour guess: ${fb}  *${guess.toUpperCase()}*\n\nThe word was *${game.word.toUpperCase()}*.\nAttempts: ${game.guesses.length}/${MAX_ATTEMPTS}`);
        }

        if (game.guesses.length >= MAX_ATTEMPTS) {
            GAMES.delete(key);
            return ctx.reply(`💀 *Game Over!*\n\nThe word was *${game.word.toUpperCase()}*.\n\n${renderBoard(game)}`);
        }

        return ctx.reply(renderBoard(game));
    }
};