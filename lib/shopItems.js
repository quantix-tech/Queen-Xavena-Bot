export const SHOP_ITEMS = {
    // ─── UTILITIES ───
    laptop: { id: 'laptop', name: '💻 Laptop', price: 2500, description: '+30% Work & Task income per laptop', type: 'passive' },
    phone: { id: 'phone', name: '📱 Smartphone', price: 500, description: 'Required for Social Media Tasks', type: 'passive' },
    shield: { id: 'shield', name: '🛡️ Shield', price: 1500, description: 'Blocks one robbery', type: 'consumable' },
    clover: { id: 'clover', name: '🍀 Lucky Clover', price: 900, description: 'Better rob success (55%)', type: 'passive' },
    pizza: { id: 'pizza', name: '🍕 Pizza', price: 50, description: 'Restores 20 Stamina. Just delicious', type: 'consumable' },
    crown: { id: 'crown', name: '👑 Crown', price: 25000, description: 'Ultimate flex', type: 'cosmetic' },

    // ─── FURNITURE (RESTORES METERS) ───
    bed: { id: 'bed', name: '🛏️ Comfy Bed', price: 3000, description: 'Passively restores stamina', type: 'furniture' },
    sofa: { id: 'sofa', name: '🛋️ Luxury Sofa', price: 2000, description: 'Passively restores entertainment', type: 'furniture' },
    tv: { id: 'tv', name: '📺 Smart TV', price: 5000, description: 'Better entertainment', type: 'furniture' },
    ps5: { id: 'ps5', name: '🎮 PS5', price: 12000, description: 'Best entertainment', type: 'furniture' },

    // ─── VEHICLES (ASSETS) ───
    bicycle: { id: 'bicycle', name: '🚲 Bicycle', price: 1000, description: 'Cheapest transport', type: 'asset' },
    keke: { id: 'keke', name: '🛺 Keke Napep', price: 3500, description: 'A local tricycle', type: 'asset' },
    bike: { id: 'bike', name: '🏍️ Motorcycle', price: 5000, description: 'Fast and furious', type: 'asset' },
    corolla: { id: 'corolla', name: '🚗 Toyota Corolla', price: 12000, description: 'Reliable daily driver', type: 'asset' },
    camry: { id: 'camry', name: '🚙 Toyota Camry', price: 15000, description: 'Classic comfort', type: 'asset' },
    benz: { id: 'benz', name: '🚘 Mercedes Benz', price: 45000, description: 'Luxury at its finest', type: 'asset' },
    porsche: { id: 'porsche', name: '🏎️ Porsche 911', price: 90000, description: 'Sports car', type: 'asset' },
    lambo: { id: 'lambo', name: '🏎️ Lamborghini', price: 150000, description: 'Pure speed', type: 'asset' },
    bugatti: { id: 'bugatti', name: '🚀 Bugatti Chiron', price: 500000, description: 'Hypercar king', type: 'asset' },

    // ─── PROPERTIES (ASSETS) ───
    kiosk: { id: 'kiosk', name: '🏪 Kiosk', price: 5000, description: 'A small business', type: 'asset' },
    apartment: { id: 'apartment', name: '🏢 Apartment', price: 25000, description: 'A decent place to live', type: 'asset' },
    duplex: { id: 'duplex', name: '🏘️ Duplex', price: 80000, description: 'Spacious family home', type: 'asset' },
    penthouse: { id: 'penthouse', name: '🏙️ Penthouse', price: 250000, description: 'Top-floor luxury', type: 'asset' },
    mansion: { id: 'mansion', name: '🏰 Mansion', price: 500000, description: 'The ultimate flex', type: 'asset' },
    island: { id: 'island', name: '🏝️ Private Island', price: 2000000, description: 'Beyond money', type: 'asset' },

// ─── WEAPONS (FOR HUNTING) ───
knife:  { id: 'knife',  name: '🔪 Knife',       price: 1500,  description: 'Basic hunting weapon (+100-300 coins)', type: 'weapon' },
bow:    { id: 'bow',    name: '🏹 Bow',         price: 3000,  description: 'Silent but deadly (+200-600 coins)', type: 'weapon' },
rifle:  { id: 'rifle',  name: '🔫 Rifle',       price: 8000,  description: 'Good for medium game (+300-800 coins)', type: 'weapon' },
sniper: { id: 'sniper', name: '🎯 Sniper Rifle', price: 20000, description: 'One-shot kills (+800-2000 coins)', type: 'weapon' }
};

export function getItem(itemId) {
    return SHOP_ITEMS[itemId?.toLowerCase()];
}

export function getUserAssets(inventory, type = 'asset') {
    return Object.keys(inventory || {}).filter(id => SHOP_ITEMS[id]?.type === type && inventory[id] > 0);
}

export function getUserPassives(inventory) {
    return Object.keys(inventory || {}).filter(id => SHOP_ITEMS[id]?.type === 'passive' && inventory[id] > 0);
}