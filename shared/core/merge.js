import { dur, seconds, timing, format, offset, midnight } from './time.js';
import { money } from './billing.js';
import { revision, validate } from './journal.js';
function rowState(book) {
    return new Map([...book.entries.map(e => [e[6].id, { v: e[6], e }]), ...book.deleted.map(v => [v.id, { v }])]);
}
function describe(s) {
    if (!s)
        return 'Нет записи';
    if (!s.e)
        return 'Удалено · ' + format(s.v.day) + '\n' + s.v.text;
    const e = s.e;
    return format(e[0]) + ' · ' + dur(seconds(e)) + '\n' + e[1] + (e[3] ? '\n' + e[3] : '') + (e[5] ? '\n' + timing(e) : '') + (e[4] ? '\nОтправлено' : '');
}
function compareBooks(localBook, other) {
    const ours = rowState(localBook), theirs = rowState(other), changes = [];
    let same = 0, older = 0, blocked = 0;
    const incomingReports = new Map();
    for (const r of other.reports)
        incomingReports.set(r.id, []);
    for (const e of other.entries)
        if (e[4])
            incomingReports.get(e[4]).push(e);
    for (const [id, b] of theirs) {
        if (b.e?.[4])
            continue;
        const a = ours.get(id);
        if (a?.v.rev === b.v.rev) {
            if (JSON.stringify(a.e) !== JSON.stringify(b.e))
                throw Error('Одинаковые версии имеют разное содержимое. Проверьте файл.');
            same++;
            continue;
        }
        if (a?.v.parents.includes(b.v.rev)) {
            older++;
            continue;
        }
        if (a?.e?.[4]) {
            blocked++;
            continue;
        }
        const conflict = a && !b.v.parents.includes(a.v.rev);
        if (!a && !b.e) {
            older++;
            continue;
        }
        const kind = conflict ? 'Конфликт версий' : !b.e ? 'Удаление' : !a ? 'Новая запись' : !a.e ? 'Восстановление' : 'Изменение';
        const overlap = b.e?.[5] && localBook.entries.some(e => e[6].id !== id && e[0] === b.e[0] && e[5] && e[5].start < b.e[5].end && e[5].end > b.e[5].start);
        changes.push({
            a, b, title: kind + (overlap ? ' · пересечение времени' : ''), left: describe(a), right: describe(b), checked: !a && !!b.e && !overlap
        });
    }
    for (const r of other.reports) {
        const rows = incomingReports.get(r.id), localReport = localBook.reports.find(l => l.id === r.id);
        if (localReport) {
            if (localReport.rate !== r.rate || localReport.from !== r.from || localReport.to !== r.to ||
                localBook.entries.filter(e => e[4] === r.id).length !== rows.length ||
                rows.some(e => JSON.stringify(ours.get(e[6].id)?.e?.slice(0, 6)) !== JSON.stringify(e.slice(0, 6))))
                throw Error('Разные версии уже отправленного отчёта. Автоматическая замена архива запрещена.');
            same += rows.length;
            continue;
        }
        if (rows.some(e => ours.get(e[6].id)?.e?.[4])) {
            blocked += rows.length;
            continue;
        }
        const list = rows.map(e => ours.get(e[6].id));
        changes.push({
            r, rows, title: 'Отправленный отчёт целиком · ' + money(r.rate) + '/ч',
            left: list.map(describe).join('\n\n'), right: rows.map(e => describe({ e })).join('\n\n'), checked: false
        });
    }
    if (localBook.hourly !== other.hourly)
        changes.push({
            rate: other.hourly, title: 'Ставка для новых отчётов', left: money(localBook.hourly) + '/ч', right: money(other.hourly) + '/ч', checked: false
        });
    return { changes, same, older, blocked };
}
function applyChanges(book, chosen) {
    const state = rowState(book);
    function take(b) {
        const a = state.get(b.v.id);
        if (a?.e?.[4])
            throw Error('Нельзя изменить отправленную запись.');
        const v = a && !b.v.parents.includes(a.v.rev) ? revision(b.v, a.v) : b.v;
        if (b.e) {
            if (b.e[0] > offset(0) || (b.e[5] && midnight(b.e[0]) + b.e[5].end > Math.floor(Date.now() / 1000)))
                throw Error('В файле есть работа из будущего.');
            if (!a?.e && !b.e[5] && book.entries.some(e => !e[5] && e[0] === b.e[0] && e[1] === b.e[1] && e[2] === b.e[2]))
                throw Error('Возможный дубль старой записи. Снимите отметку с повторной работы.');
            const copy = structuredClone(b.e);
            copy[6] = v;
            state.set(v.id, { e: copy, v });
        }
        else
            state.set(v.id, { v: { ...b.v, ...v } });
    }
    for (const c of chosen) {
        if (c.rate !== undefined)
            book.hourly = c.rate;
        else if (c.r) {
            book.reports.push(structuredClone(c.r));
            for (const e of c.rows)
                take({ e, v: e[6] });
        }
        else
            take(c.b);
    }
    book.entries = [];
    book.deleted = [];
    for (const s of state.values())
        if (s.e)
            book.entries.push(s.e);
        else
            book.deleted.push(s.v);
    validate(book);
}
export { compareBooks, applyChanges };
