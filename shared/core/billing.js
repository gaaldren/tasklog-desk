import { seconds } from './time.js';
const money = k => (k / 100).toLocaleString('ru-RU', { minimumFractionDigits: k % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' ₽';
// Largest remainders keep the sum of rows equal to the rounded total.
function prices(rows, rate, legacy) {
    const items = rows.map(e => {
        const n = seconds(e) * rate;
        return { e, cents: legacy ? Math.round(n / 3600) : Math.floor(n / 3600), rest: n % 3600 };
    });
    if (!legacy) {
        let count = Math.round(items.reduce((s, x) => s + x.rest, 0) / 3600);
        items.sort((a, b) => b.rest - a.rest || a.e[6].id.localeCompare(b.e[6].id));
        for (let i = 0; i < count; i++)
            items[i].cents++;
    }
    return new Map(items.map(x => [x.e, x.cents]));
}
export { money, prices };
