import allmoules from './allmoules.js'
import recettes from './recettes.js'

const hiddenMoules = new Set([
    // Add mold names here to exclude them from the public molds list,
    // while keeping their dedicated mold page available.
    // Example:
    // 'Moule 3 baguettes OHRA®'
    'Borealia® - Turbine à glace & Yaourtière'
]);

export default async function moules()
{
    // Only molds used by at least one public recipe; allmoules also includes private-only molds (ebooks).
    const publicMolds = new Set((await recettes()).map(r => r.mold?.name));
    return (await allmoules()).filter(m => publicMolds.has(m.name) && !hiddenMoules.has(m.name));
};