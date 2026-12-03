export const SHOP_ITEMS = {
    // ─── UTILITIES ───
    laptop: { id: 'laptop', name: '💻 Laptop', price: 2500, description: '+30% work income', type: 'passive' },
    shield: { id: 'shield', name: '🛡️ Shield', price: 1500, description: 'Blocks one robbery', type: 'consumable' },
    clover: { id: 'clover', name: '🍀 Lucky Clover', price: 900, description: 'Better rob success (55%)', type: 'passive' },
    pizza: { id: 'pizza', name: '🍕 Pizza', price: 50, description: 'Just delicious', type: 'consumable' },
    crown: { id: 'crown', name: '👑 Crown', price: 25000, description: 'Ultimate flex', type: 'cosmetic' },

    // ─── VEHICLES (ASSETS) ───
    bicycle: { id: 'bicycle', name: '🚲 Bicycle', price: 1000, description: 'A simple start', type: 'asset' },
    bike: { id: 'bike', name: '🏍️ Motorcycle', price: 5000, description: 'Fast and furious', type: 'asset' },
    camry: { id: 'camry', name: '🚗 Toyota Camry', price: 15000, description: 'Reliable daily driver', type: 'asset' },
    benz: { id: 'benz', name: '🚘 Mercedes Benz', price: 45000, description: 'Luxury at its finest', type: 'asset' },
    lambo: { id: 'lambo', name: '🏎️ Lamborghini', price: 150000, description: 'Pure speed', type: 'asset' },

    // ─── PROPERTIES (ASSETS) ───
    apartment: { id: 'apartment', name: '🏢 Apartment', price: 25000, description: 'A decent place to live', type: 'asset' },
    mansion: { id: 'mansion', name: '🏰 Mansion', price: 500000, description: 'The ultimate flex', type: 'asset' }
};

export function getItem(itemId) {
    return SHOP_ITEMS[itemId?.toLowerCase()];
}