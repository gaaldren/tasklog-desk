import test from 'node:test';
import assert from 'node:assert/strict';
import { checkWork, midnight, seconds, splitWork } from '../shared/core/time.js';
import { prices } from '../shared/core/billing.js';
import { decode, emptyBook, markSent, removeRow, revision, validate } from '../shared/core/journal.js';
import { applyChanges, compareBooks } from '../shared/core/merge.js';
import { createHost } from '../shared/platform/bridge.js';

const date = '2024-01-19';
const day = midnight(date);
const meta = { created: '2024-01-19T13:00:00Z', changed: null };

function sample(index = 0) {
    const [row] = splitWork(day + 36000 + index * 300, 300, 'Работа ' + index, '', meta);
    row[6] = revision();
    return row;
}
function journal() {
    return { ...emptyBook(), entries: [sample()], hourly: 100000 };
}
function edit(book, text) {
    const row = book.entries[0];
    row[1] = text;
    row[6] = revision(row[6]);
}

test('Переход через полночь МСК сохраняет секунды', () => {
    const rows = splitWork(day + 617, 1800, 'Задача', '', meta);
    assert.deepEqual(rows.map(e => [e[0], seconds(e)]), [['2024-01-18', 1183], [date, 617]]);
});

test('Соседние интервалы разрешены, пересечение отклоняется', () => {
    checkWork([sample(1)], [sample()], day + 36300, day + 40000);
    assert.throws(() => checkWork([sample()], [sample()], day + 36000, day + 40000), /занято/);
});

test('Проверка будущего времени не зависит от системных часов', () => {
    assert.throws(() => checkWork([sample()], [], day + 36000, day + 35999), /будущем/);
});

test('Итог по 12 строкам в точности равен часовой ставке', () => {
    const rows = Array.from({ length: 12 }, (_, i) => sample(i));
    const total = lines => Array.from(lines.values()).reduce((a, b) => a + b, 0);
    const amounts = prices(rows, 100000, false);
    assert.equal(total(amounts), 100000);
    assert.deepEqual(amounts, prices([...rows].reverse(), 100000, false));
    assert.equal(total(prices(rows, 100000, true)), 99996);
});

test('Две копии старого журнала получают одинаковые ID', async () => {
    const raw = JSON.stringify({ format: 1, entries: [sample().slice(0, 6)], hourly: 0, reports: [] });
    const first = await decode(raw);
    assert.equal(first.format, 2);
    assert.deepEqual(first, await decode(raw));
    assert.deepEqual(await decode(JSON.stringify(first)), first);
});

test('Нельзя загрузить две старые записи по 24 часа на один день', async () => {
    const entries = [[date, 'A', 1440], [date, 'Б', 1440]];
    await assert.rejects(decode(JSON.stringify({format: 1, entries, reports: [], hourly: 0})), /24 часа/);
});

test('При независимых правках можно принять только новую запись', () => {
    const local = journal();
    const remote = structuredClone(local);
    edit(local, 'Локальная версия');
    edit(remote, 'Другая версия');
    remote.entries.push(sample(1));
    const { changes } = compareBooks(local, remote);
    assert.equal(changes.length, 2);
    applyChanges(local, changes.filter(c => c.checked));
    assert.equal(local.entries[0][1], 'Локальная версия');
    assert.equal(local.entries.length, 2);
    const pending = compareBooks(local, remote).changes;
    assert.equal(pending.length, 1);
    assert.match(pending[0].title, /Конфликт/);
    applyChanges(local, pending);
    assert.equal(local.entries[0][1], 'Другая версия');
    assert.equal(compareBooks(local, remote).changes.length, 0);
});

test('Устаревший файл не возвращает удалённую запись', () => {
    const local = journal();
    const previous = structuredClone(local);
    const remote = structuredClone(local);
    removeRow(remote, remote.entries[0]);
    const changes = compareBooks(local, remote).changes;
    assert.equal(changes[0].checked, false);
    applyChanges(local, changes);
    assert.equal(local.entries.length, 0);
    assert.equal(compareBooks(local, previous).changes.length, 0);
});

test('Ставка отправленного отчёта сохраняется, правка из сторонней копии блокируется', () => {
    const local = journal();
    const remote = structuredClone(local);
    markSent(local, date, date);
    local.hourly = 160000;
    edit(remote, 'Изменено');
    assert.equal(local.reports[0].rate, 100000);
    assert.equal(compareBooks(local, remote).blocked, 1);
    assert.throws(() => markSent(local, date, date), /Нет работ/);
    local.reports[0].from = local.reports[0].to = '2024-01-01';
    assert.throws(() => validate(local), /вне периода/);
});

test('Передача отчёта включает все его строки, повторный импорт безопасен', () => {
    const local = emptyBook();
    const remote = journal();
    remote.entries.push(sample(1));
    markSent(remote, date, date);
    applyChanges(local, compareBooks(local, remote).changes);
    assert.equal(local.reports.length, 1);
    assert.equal(local.entries.length, 2);
    assert.equal(compareBooks(local, remote).changes.length, 0);
});

test('Оболочка может отвечать не по порядку и возвращать ошибку', async () => {
    const requests = [];
    let receive;
    const host = createHost({
        addEventListener(type, cb) { assert.equal(type, 'message'); receive = cb; },
        postMessage(message) { requests.push(message); }
    });
    const load = host('load');
    const copy = host('backup');
    receive({ data: { id: requests[1].id, result: 'previous' } });
    receive({ data: { id: requests[0].id, error: 'Ошибка чтения' } });
    assert.equal(await copy, 'previous');
    await assert.rejects(load, /Ошибка чтения/);
});
