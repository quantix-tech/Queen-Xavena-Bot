export const STOCKS = {
    'QXB': { name: 'QueenXavena Corp', price: 500, volatility: 0.15 },
    'WAT': { name: 'WhatsApp Inc', price: 1200, volatility: 0.10 },
    'MTA': { name: 'Meta Platforms', price: 3000, volatility: 0.08 },
    'AIX': { name: 'AI Innovations', price: 800, volatility: 0.25 },
    'BTC': { name: 'Crypto Fund', price: 5000, volatility: 0.30 }
};

let lastUpdate = Date.now();

export function updatePrices() {
    if (Date.now() - lastUpdate < 60 * 60 * 1000) return;
    for (const [sym, s] of Object.entries(STOCKS)) {
        const change = (Math.random() - 0.5) * 2 * s.volatility;
        s.price = Math.max(10, Math.round(s.price * (1 + change)));
    }
    lastUpdate = Date.now();
}

export function getStock(sym) { return STOCKS[sym?.toUpperCase()]; }