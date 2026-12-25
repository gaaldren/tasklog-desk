function offset(days) {
    return new Date(Date.now() + 3 * 3600000 + days * 86400000).toISOString().slice(0, 10);
}
function local(d) {
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
const format = d => new Date(d + 'T12:00:00').toLocaleDateString('ru', { day: 'numeric', month: 'long', year: 'numeric' });
function dur(sec) {
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return [h && h + ' ч', m && m + ' мин', s && s + ' с'].filter(Boolean).join(' ') || '0 мин';
}
function seconds(e) { return e[5] ? e[5].end - e[5].start : e[2] * 60; }
function clock(sec) {
    return [Math.floor(sec / 3600), Math.floor(sec % 3600 / 60), sec % 60].map(v => String(v).padStart(2, '0')).join(':');
}
function dateTime(iso) {
    return new Date(iso).toLocaleString('ru-RU', {
        timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
}
function timing(e) {
    const t = e[5];
    if (!t)
        return 'Старая запись · интервал и время внесения неизвестны';
    return clock(t.start) + ' — ' + clock(t.end) + ' МСК\n' + (t.created ? 'Внесено ' + dateTime(t.created) + ' МСК' : 'Время внесения неизвестно') + (t.changed ? ' · Изменено ' + dateTime(t.changed) + ' МСК' : '');
}
function checkDay(day, rows) {
    const sorted = rows.slice().sort((a, b) => (a[5]?.start ?? Infinity) - (b[5]?.start ?? Infinity));
    let end = -1, total = 0;
    for (const row of sorted) {
        if (row[5]) {
            if (row[5].start < end)
                throw Error('Пересечение интервалов за ' + format(day) + ': ' + clock(row[5].start) + ' уже занято.');
            end = row[5].end;
        }
        total += seconds(row);
    }
    if (total > 86400)
        throw Error('Сумма за ' + format(day) + ' превышает 24 часа, включая прежние записи.');
}
// End points are whole seconds since the epoch. Calendar-day boundaries use the report timezone.
function midnight(day) { return Date.parse(day + 'T00:00:00+03:00') / 1000; }
function splitWork(finish, length, text, url, details) {
    const rows = [];
    let cursor = finish - length;
    while (cursor < finish) {
        const day = new Date((cursor + 10800) * 1000).toISOString().slice(0, 10), base = midnight(day);
        const stop = Math.min(finish, base + 86400);
        rows.push([day, text, (stop - cursor) / 60, url, null, { ...details, start: cursor - base, end: stop - base }]);
        cursor = stop;
    }
    return rows;
}
function checkWork(rows, existing, finish, now = Math.floor(Date.now() / 1000)) {
    if (finish > now)
        throw Error('Работа не может заканчиваться в будущем. Проверьте время по Москве.');
    for (const row of rows) {
        const t = row[5];
        const clash = existing.find(e => e[0] === row[0] && e[5] && e[5].start < t.end && e[5].end > t.start);
        if (clash)
            throw Error('Уже занято ' + format(row[0]) + ' с ' + clock(clash[5].start) + ' до ' + clock(clash[5].end) + ' МСК. Измените окончание или длительность.');
    }
    for (const day of new Set(rows.map(row => row[0])))
        checkDay(day, [...existing, ...rows].filter(row => row[0] === day));
}
export { offset, local, format, dur, seconds, clock, timing, checkDay, midnight, splitWork, checkWork };
