import { local, seconds, checkDay } from './time.js';
// A work item is [date, text, minutes, url, reportId, timing, version].
// Version ancestry distinguishes independent edits from older copies.
const uuid = () => crypto.randomUUID();
const emptyBook = () => ({ format: 2, entries: [], reports: [], hourly: 0, deleted: [] });
function revision(...previous) {
    const parents = new Set();
    for (const v of previous)
        if (v) {
            parents.add(v.rev);
            for (const p of v.parents)
                parents.add(p);
        }
    return { id: previous[0]?.id || uuid(), rev: uuid(), parents: [...parents] };
}
function validUrl(raw) {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.') || u.username || u.password)
        throw Error('Проверьте ссылку.');
    return u.href;
}
const isDay = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && d >= '1900-01-01' && local(new Date(d + 'T12:00:00')) === d;
function validate(data, old = false) {
    const rate = n => Number.isSafeInteger(n) && n >= 0 && n <= 999999999;
    const id = s => typeof s === 'string' && s.length > 0 && s.length < 160;
    if (data?.format !== (old ? 1 : 2) || !rate(data.hourly) || !Array.isArray(data.entries) || !Array.isArray(data.reports) || (!old && !Array.isArray(data.deleted)))
        throw Error('Формат файла не распознан.');
    const reports = new Map(), seen = new Set(), days = new Map();
    function version(v) {
        if (!v || !id(v.id) || seen.has(v.id) || !id(v.rev) || !Array.isArray(v.parents) || !v.parents.every(id) || v.parents.includes(v.rev))
            throw Error('Некорректная или повторная версия записи.');
        seen.add(v.id);
    }
    for (const r of data.reports) {
        if (!r || !id(r.id) || reports.has(r.id) || !isDay(r.from) || !isDay(r.to) || r.to < r.from || !rate(r.rate))
            throw Error('Некорректный отчёт.');
        reports.set(r.id, r);
    }
    for (const e of data.entries) {
        if (!Array.isArray(e) || !isDay(e[0]) || typeof e[1] !== 'string' || !e[1].trim() || (!e[5] && (!Number.isInteger(e[2]) || e[2] < 1 || e[2] > 1440)))
            throw Error('Некорректная запись.');
        if (e[3] != null && typeof e[3] !== 'string')
            throw Error('Некорректная ссылка.');
        if (e[3])
            validUrl(e[3]);
        if (e[4] != null && typeof e[4] !== 'string')
            throw Error('Некорректная ссылка на отчёт.');
        if (e[4]) {
            const r = reports.get(e[4]);
            if (!r || e[0] < r.from || e[0] > r.to)
                throw Error('Дата работы вне периода отчёта.');
        }
        const t = e[5];
        if (t && (!Number.isInteger(t.start) || !Number.isInteger(t.end) || t.start < 0 || t.start >= t.end || t.end > 86400 || e[2] !== seconds(e) / 60 || ![t.created, t.changed].every(v => v === null || (typeof v === 'string' && Number.isFinite(Date.parse(v))))))
            throw Error('Некорректный интервал или отметка времени.');
        if (!old)
            version(e[6]);
        if (!days.has(e[0]))
            days.set(e[0], []);
        days.get(e[0]).push(e);
    }
    if (!old)
        for (const d of data.deleted) {
            version(d);
            if (!isDay(d.day) || typeof d.text !== 'string')
                throw Error('Некорректная отметка удаления.');
        }
    for (const [day, rows] of days)
        checkDay(day, rows);
}
async function legacyId(parts) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts)));
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}
async function decode(raw) {
    const data = JSON.parse(raw?.replace(/^\uFEFF/, '') || 'null');
    if (data?.format === 1) {
        validate(data, true);
        const counts = new Map();
        for (const e of data.entries) {
            const key = e[5]?.created ? [e[5].created, e[0]] : e.slice(0, 4);
            const k = JSON.stringify(key), n = counts.get(k) || 0;
            counts.set(k, n + 1);
            e[3] = e[3] || '';
            e[4] = e[4] || null;
            e[5] = e[5] || null;
            e[6] = { id: await legacyId([key, n]), rev: await legacyId(e.slice(0, 6)), parents: [] };
        }
        for (const r of data.reports)
            r.rounding = 'line';
        data.format = 2;
        data.deleted = [];
    }
    validate(data);
    return data;
}
function chronological(a, b) {
    return b[0].localeCompare(a[0]) || (b[5]?.start ?? -1) - (a[5]?.start ?? -1);
}
function removeRow(book, e) {
    book.entries.splice(book.entries.indexOf(e), 1);
    book.deleted.push({ ...revision(e[6]), day: e[0], text: e[1].slice(0, 160) });
}
export function markSent(book, from, to, id = uuid()) {
    const items = book.entries.filter(e => !e[4] && e[0] >= from && e[0] <= to);
    if (!items.length)
        throw Error('Нет работ для отправки.');
    book.reports.push({ id, from, to, rate: book.hourly });
    for (const entry of items) {
        entry[4] = id;
        entry[6] = revision(entry[6]);
    }
    return id;
}
export { emptyBook, revision, validUrl, isDay, validate, decode, chronological, removeRow };
