import { offset, format, dur, seconds, midnight, timing, splitWork, checkWork } from './core/time.js';
import { validUrl, isDay, validate, chronological, removeRow, revision, markSent } from './core/journal.js';
import { money, prices } from './core/billing.js';
import { createHost } from './platform/bridge.js';
import { $, buttonText, plural } from './ui/elements.js';
import { createEntryList } from './ui/entries.js';
import { createControls } from './ui/controls.js';
import { setupUpdates } from './ui/updates.js';
import { setupExchange } from './ui/exchange.js';
const host = createHost(window.journalBridge ?? window.chrome?.webview);
const session = { key: '', stamp: '', ready: false };
let deleted = [], priceMap = new Map(), tabName = 'journal';
let entries = [], reports = [], hourly = 0, active = '', writing = false;
const reportRate = () => reports.find(r => r.id === active)?.rate ?? hourly;
function warning(message, ok = false) {
    $('warning').classList.toggle('ok', ok);
    $('warning').textContent = message;
    $('warning').hidden = !message;
    if (message && session.ready && !$('mergeDialog').open && !$('entryDialog').open)
        $('warning').scrollIntoView({ block: 'nearest' });
}
function ask(title, text, action) {
    const dialog = $('decision');
    dialog.returnValue = '';
    $('decisionTitle').textContent = title;
    $('decisionText').textContent = text;
    $('decisionYes').textContent = action;
    return new Promise(resolve => {
        dialog.addEventListener('close', () => resolve(dialog.returnValue === 'yes'), { once: true });
        dialog.showModal();
    });
}
function book() { return { format: 2, entries, reports, hourly, deleted }; }
function setBook(data) { ({ entries, reports, hourly, deleted } = data); }
async function commit(change, op = 'save') {
    if (writing)
        return false;
    writing = true;
    const targets = [document.querySelector('main'), $('entryDialog'), $('mergeDialog'), $('rescue')];
    targets.forEach(el => el.inert = true);
    try {
        const next = structuredClone(book());
        change(next);
        validate(next);
        const saved = await host(op, { stamp: session.stamp, data: JSON.stringify(next, null, 2) });
        session.stamp = saved.stamp;
        setBook(next);
        warning('');
        return true;
    }
    catch (e) {
        if ($('mergeDialog').open)
            $('mergeError').textContent = e.message;
        else if ($('entryDialog').open) {
            $('feedback').textContent = e.message;
            $('feedback').classList.remove('ok');
            $('meta').textContent = e.message;
        }
        else if (!session.ready)
            $('reason').textContent = e.message;
        else
            warning(e.message);
        return false;
    }
    finally {
        writing = false;
        targets.forEach(el => el.inert = false);
        document.querySelector('main').inert = !session.ready;
    }
}
$('rateInput').value = hourly ? String(hourly / 100).replace('.', ',') : '';
$('rateInput').oninput = () => { $('rateMsg').textContent = ''; };
$('rateForm').onsubmit = async (event) => {
    event.preventDefault();
    const value = $('rateInput').value.trim().replace(',', '.');
    if (value && !/^\d{1,7}(\.\d{1,2})?$/.test(value)) {
        $('rateMsg').textContent = 'Введите ставку с точностью до копейки.';
        return;
    }
    if (!await commit(next => { next.hourly = Math.round(Number(value) * 100); }))
        return;
    $('rateMsg').textContent = 'Ставка сохранена в журнале';
    render();
};
$('to').value = offset(0);
$('from').value = offset(-13);
let lastToday = offset(0);
function refreshToday() {
    const today = offset(0);
    if (today === lastToday || !session.ready)
        return;
    if (!editing && live)
        resetTime();
    else
        updateInterval();
    refreshPeriod();
    if (!active) {
        const preset = document.querySelector('.preset[aria-pressed="true"]')?.dataset.days;
        if (preset === '14' || preset === 'month') {
            $('to').value = today;
            $('from').value = preset === '14' ? offset(-13) : today.slice(0, 8) + '01';
        }
    }
    lastToday = today;
    render();
}
window.addEventListener('focus', refreshToday);
document.addEventListener('visibilitychange', () => { if (!document.hidden)
    refreshToday(); });
setInterval(refreshToday, 60000);
let limit = 60;
function renderAll() {
    const q = $('query').value.trim().toLocaleLowerCase('ru'), a = $('since').value, b = $('until').value, s = $('status').value;
    const found = entries.filter(e => (!a || e[0] >= a) && (!b || e[0] <= b) && (!s || (s === 'sent') === !!e[4]) &&
        (!q || [e[1], e[3]].join(' ').toLocaleLowerCase('ru').includes(q))).sort(chronological);
    $('countAll').textContent = found.length + ' ' + plural(found.length, ['запись', 'записи', 'записей']);
    updateFilters();
    buttonText($('timeAll'), dur(found.reduce((sum, e) => sum + seconds(e), 0)), 'clock');
    draw(found.slice(0, limit), 'allRows', found);
    if (a && b && b < a)
        $('allRows').textContent = 'Дата начала позже даты окончания.';
    else if (!found.length)
        emptyState($('allRows'), entries.length ? 'По выбранным условиям записей нет' : 'В журнале пока нет записей');
    $('more').hidden = found.length <= limit;
}
for (const id of ['query', 'since', 'until', 'status'])
    $(id).oninput = () => { limit = 60; renderAll(); };
$('resetFilters').onclick = () => {
    for (const id of ['query', 'since', 'until', 'status'])
        $(id).value = '';
    resetPeriod();
    limit = 60;
    renderAll();
};
$('more').onclick = () => { limit += 60; renderAll(); };
function render() {
    const recent = entries.filter(e => e[0] >= offset(-6) && e[0] <= offset(0)).sort(chronological);
    draw(recent.slice(0, 10), 'history', recent);
    $('recentCount').textContent = 'За 7 дней · ' + (recent.length > 10 ? 'показано 10 из ' + recent.length : recent.length + ' ' + plural(recent.length, ['запись', 'записи', 'записей']));
    $('currentRate').textContent = hourly ? money(hourly) + '/ч' : 'Без суммы';
    renderAll();
    updateReportFilters();
    const a = $('from').value, b = $('to').value;
    const list = entries.filter(e => (e[4] || '') === active && e[0] >= a && e[0] <= b);
    priceMap = prices(list, reportRate(), reports.find(r => r.id === active)?.rounding === 'line');
    draw(list, 'details');
    $('details').classList.toggle('priced', !!reportRate());
    $('rateLine').hidden = $('amountLine').hidden = !reportRate();
    $('rateText').textContent = money(reportRate()) + '/ч';
    $('amount').textContent = money(list.reduce((s, e) => s + priceMap.get(e), 0));
    $('sum').textContent = dur(list.reduce((s, e) => s + seconds(e), 0));
    $('period').textContent = a && b && a <= b ? format(a) + ' — ' + format(b) : 'Проверь даты периода';
    $('print').disabled = $('sendReport').disabled = !list.length;
}
function tab(name) {
    tabName = name;
    for (const id of ['journal', 'all', 'report']) {
        $(id).hidden = id !== name;
        $(id + 'Tab').setAttribute('aria-pressed', id === name);
    }
    $('title').textContent = { journal: 'Журнал работ', all: 'История', report: 'Отчёт по работам' }[name];
    if (name === 'journal')
        grow();
    moveSlider();
}
for (const id of ['journal', 'all', 'report'])
    $(id + 'Tab').onclick = () => tab(id);
$('seeAll').onclick = () => {
    $('resetFilters').click();
    tab('all');
    window.scrollTo(0, 0);
};
let live = true;
const currentClock = () => new Date(Date.now() + 10800000).toISOString().slice(11, 19);
function setTime(day, value, auto) {
    live = auto;
    $('day').value = auto ? offset(0) : day;
    $('endTime').step = value?.slice(6) && value.slice(6) !== '00' ? '1' : '60';
    $('endTime').value = auto ? '' : value;
    $('endFields').hidden = auto;
    $('endToggle').hidden = !auto;
    $('endToggle').setAttribute('aria-expanded', !auto);
    $('liveTime').hidden = !!editing;
    updateInterval();
}
function resetTime() { setTime(offset(0), '', true); }
function finishSeconds() {
    if (live)
        return Math.floor(Date.now() / 1000);
    const parts = $('endTime').value.split(':').map(Number);
    if (!isDay($('day').value) || parts.length < 2)
        throw Error('Укажите время окончания.');
    return midnight($('day').value) + parts[0] * 3600 + parts[1] * 60 + (parts[2] || 0);
}
function updateInterval() {
    const day = live ? offset(0) : $('day').value;
    if ($('day').dataset.shown !== day) {
        buttonText($('day'), day === offset(0) ? 'Сегодня' : day === offset(-1) ? 'Вчера' : shortRange(day, day), 'calendar', true);
        $('day').dataset.shown = day;
    }
    const len = durationSeconds();
    $('interval').textContent = '';
    if (!(len > 0 && len <= 86400))
        return;
    try {
        const finish = finishSeconds(), start = finish - len;
        const point = s => {
            const d = new Date((s + 10800) * 1000).toISOString();
            return (d.slice(0, 10) === day ? '' : format(d.slice(0, 10)) + ' ') + d.slice(11, live || s % 60 ? 19 : 16);
        };
        $('interval').textContent = point(start) + ' — ' + point(finish) + ' МСК';
    }
    catch { }
}
$('endToggle').onclick = () => {
    setTime(offset(0), currentClock().slice(0, 5), false);
    $('endTime').focus();
    saveDraft();
};
$('liveTime').onclick = () => { $('feedback').textContent = ''; resetTime(); saveDraft(); };
$('form').addEventListener('input', updateInterval);
setInterval(() => {
    if (session.ready && live && !$('journal').hidden && $('interval').textContent)
        updateInterval();
}, 1000);
let selected = null, editing = null, draft = null, opener = null;
function deletionMode(active) {
    $('confirmDelete').hidden = !active;
    buttonText($('deleteEntry'), active ? 'Да, удалить' : 'Удалить', 'trash');
    buttonText($('editEntry'), active ? 'Отмена' : 'Изменить', active ? 'x' : 'edit');
}
function refreshCard(entry) {
    selected = entry;
    deletionMode(false);
    $('deleteEntry').parentNode.hidden = !!entry[4];
    $('meta').textContent = format(entry[0]) + ' · ' + dur(seconds(entry)) + '\n' + timing(entry);
    $('fullText').textContent = entry[1];
    $('modalLink').hidden = !entry[3];
    $('modalLink').href = entry[3] || '';
}
function openEntry(entry) {
    opener = document.activeElement;
    refreshCard(entry);
    $('entryDialog').showModal();
}
$('closeEntry').onclick = () => $('entryDialog').close();
$('entryDialog').onclick = e => {
    if (e.target === $('entryDialog')) {
        const r = e.target.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            e.target.close();
    }
};
function fillForm(values) {
    const [text, hours, minutes, link, expanded] = values;
    $('work').value = text;
    $('hours').value = hours;
    $('minutes').value = minutes;
    $('link').value = link;
    $('linkBox').hidden = !expanded;
    $('linkToggle').setAttribute('aria-expanded', expanded);
    grow();
}
const formSpace = document.createElement('div');
formSpace.setAttribute('aria-hidden', 'true');
function linkLabel() {
    buttonText($('linkToggle'), $('linkBox').hidden ? 'Ссылка на результат' : 'Убрать ссылку', $('linkBox').hidden ? 'link' : 'x');
}
$('form').addEventListener('input', () => {
    $('feedback').textContent = '';
    $('feedback').classList.remove('ok');
});
function saveDraft() {
    if (editing || !session.key)
        return;
    try {
        const values = ['work', 'hours', 'minutes', 'link'].map(id => $(id).value);
        values.push(!$('linkBox').hidden, live ? null : [$('day').value, $('endTime').value]);
        if (values.slice(0, 4).some(Boolean))
            localStorage.setItem(session.key + ':minutesDraft', JSON.stringify(values));
        else
            localStorage.removeItem(session.key + ':minutesDraft');
    }
    catch { /* Draft storage is optional. */ }
}
$('form').addEventListener('input', saveDraft);
function editView(active) {
    for (const id of ['meta', 'fullText'])
        $(id).hidden = active;
    $('modalLink').hidden = active || !selected[3];
    $('deleteEntry').parentNode.hidden = active;
    $('modalTitle').textContent = active ? 'Изменить запись' : 'Запись';
}
function finishEdit() {
    closeCal();
    formSpace.replaceWith($('form'));
    editing = null;
    $('cancelEdit').hidden = true;
    buttonText($('submitEntry'), 'Добавить запись', 'plus');
    document.querySelector('label[for=work]').textContent = 'Новая запись';
    fillForm(draft);
    setTime(...draft[6]);
    linkLabel();
    $('feedback').textContent = draft[5];
    draft = null;
    editView(false);
}
$('editEntry').onclick = () => {
    if (!$('confirmDelete').hidden) {
        deletionMode(false);
        return;
    }
    draft = ['work', 'hours', 'minutes', 'link'].map(id => $(id).value);
    draft.push(!$('linkBox').hidden, $('feedback').textContent, [$('day').value, $('endTime').value, live]);
    editing = selected;
    formSpace.style.height = $('form').getBoundingClientRect().height + 'px';
    $('form').before(formSpace);
    $('entryDialog').querySelector('article').append($('form'));
    editView(true);
    $('feedback').textContent = '';
    document.querySelector('label[for=work]').textContent = 'Описание';
    fillForm([editing[1], Math.floor(seconds(editing) / 3600), Math.floor(seconds(editing) % 3600 / 60), editing[3] || '', !!editing[3]]);
    if (editing[5]) {
        const end = midnight(editing[0]) + editing[5].end;
        const iso = new Date((end + 10800) * 1000).toISOString();
        setTime(iso.slice(0, 10), iso.slice(11, iso.slice(17, 19) === '00' ? 16 : 19), false);
    }
    else
        setTime(editing[0], '', false);
    linkLabel();
    $('cancelEdit').hidden = false;
    buttonText($('submitEntry'), 'Сохранить', 'check');
    $('work').focus();
};
$('cancelEdit').onclick = () => { finishEdit(); $('editEntry').focus(); };
$('entryDialog').addEventListener('close', () => {
    if (editing)
        finishEdit();
    if (opener?.isConnected)
        opener.focus();
    else {
        const list = tabName === 'all' ? 'allRows' : tabName === 'report' ? 'details' : 'history';
        const rows = [...$(list).querySelectorAll('.openEntry')];
        (rows.find(b => b.entry === selected) || rows[0] || $($('journal').hidden ? 'reportTab' : 'work')).focus();
    }
});
$('deleteEntry').onclick = async () => {
    if ($('confirmDelete').hidden) {
        deletionMode(true);
        $('editEntry').focus();
        return;
    }
    const index = entries.indexOf(selected);
    if (index < 0 || selected[4] || !await commit(next => removeRow(next, next.entries[index])))
        return;
    $('entryDialog').close();
    if (editing === selected)
        finishEdit();
    render();
    const section = tabName === 'all' ? 'allRows' : tabName === 'report' ? 'details' : 'history';
    ($(section).querySelector('button') || $($('journal').hidden ? 'reportTab' : 'work')).focus();
};
const grow = () => {
    const field = $('work');
    field.style.height = 'auto';
    field.style.height = field.scrollHeight + 'px';
};
$('work').oninput = grow;
window.addEventListener('resize', grow);
$('linkToggle').onclick = () => {
    const show = $('linkBox').hidden;
    $('linkBox').hidden = !show;
    $('linkToggle').setAttribute('aria-expanded', show);
    linkLabel();
    if (show)
        $('link').focus();
    else
        $('link').value = '';
    saveDraft();
};
function durationSeconds() {
    const h = Number($('hours').value), m = Number($('minutes').value);
    return editing && h === Math.floor(seconds(editing) / 3600) && m === Math.floor(seconds(editing) % 3600 / 60) ? seconds(editing) : (h * 60 + m) * 60;
}
$('form').onsubmit = async (ev) => {
    ev.preventDefault();
    $('feedback').classList.remove('ok');
    try {
        const text = $('work').value.trim(), length = durationSeconds(), raw = $('link').value.trim();
        if (!text || !['hours', 'minutes'].every(id => /^\d{0,2}$/.test($(id).value.trim())) || Number($('minutes').value) > 59 || length < 1 || length > 86400)
            throw Error('Укажите описание и длительность до 24 часов. Минуты — от 0 до 59.');
        let url = '';
        if (raw)
            try {
                url = validUrl(raw.includes(':') ? raw : 'https://' + raw);
            }
            catch {
                throw Error('Проверьте ссылку на результат.');
            }
        const finish = finishSeconds(), now = new Date().toISOString();
        const rows = splitWork(finish, length, text, url, { created: editing ? editing[5]?.created || null : now, changed: editing ? now : null });
        checkWork(rows, entries.filter(e => e !== editing), finish);
        if (rows.length > 1) {
            const explanation = rows.map(row => format(row[0]) + ' — ' + dur(seconds(row))).join('\n');
            if (!await ask('Работа пересекает полночь', explanation + '\nВ журнале появятся две отдельные записи.', 'Разделить'))
                return;
        }
        const index = editing ? entries.indexOf(editing) : -1;
        if (editing && (index < 0 || editing[4]))
            return;
        for (const row of rows)
            row[6] = revision();
        if (editing) {
            (rows.find(e => e[0] === editing[0]) || rows[0])[6] = revision(editing[6]);
            if (!await commit(next => next.entries.splice(index, 1, ...rows)))
                return;
            selected = entries[index];
            finishEdit();
            render();
            refreshCard(selected);
            $('editEntry').focus();
            return;
        }
        if (!await commit(next => next.entries.unshift(...rows)))
            return;
        $('hours').value = $('minutes').value = $('work').value = '';
        if (!$('linkBox').hidden)
            $('linkToggle').click();
        resetTime();
        saveDraft();
        $('feedback').classList.add('ok');
        $('feedback').textContent = 'Сохранено · ' + dur(length) + ' · ' + rows.map(e => format(e[0])).join(' / ');
        render();
        grow();
        $('work').focus();
    }
    catch (e) {
        $('feedback').textContent = e.message;
    }
};
$('print').onclick = async () => {
    $('print').disabled = true;
    try {
        await host('pdf', { period: $('from').value + ' — ' + $('to').value });
    }
    catch (e) {
        warning(e.message);
    }
    finally {
        render();
    }
};
function choosePreset(mode) {
    document.querySelectorAll('.preset').forEach(p => p.setAttribute('aria-pressed', p.dataset.days === mode));
    if (mode !== 'custom') {
        $('to').value = offset(0);
        $('from').value = mode === 'month' ? offset(0).slice(0, 8) + '01' : offset(-13);
    }
    render();
}
for (const p of document.querySelectorAll('.preset:not(#reportPeriod)'))
    p.onclick = () => choosePreset(p.dataset.days);
function setReport(id) {
    active = id;
    const r = reports.find(item => item.id === id);
    $('archiveLabel').hidden = !reports.length;
    $('archive').replaceChildren(new Option('Новый отчёт', ''));
    for (const item of reports.slice().reverse())
        $('archive').add(new Option('Отправлен · ' + shortRange(item.from, item.to, true), item.id));
    $('archive').value = id;
    $('rateSettings').hidden = $('sendReport').hidden = !!r;
    document.querySelector('.filters').hidden = !!r;
    if (r) {
        $('from').value = r.from;
        $('to').value = r.to;
    }
    else {
        choosePreset('14');
        return;
    }
    render();
}
$('archive').onchange = () => setReport($('archive').value);
$('sendReport').onclick = async () => {
    const from = $('from').value, to = $('to').value, id = crypto.randomUUID();
    if (active || !await ask('Отметить отчёт как отправленный?', 'Ставка и состав работ сохранятся в истории.', 'Отметить'))
        return;
    if (await commit(next => markSent(next, from, to, id)))
        setReport(id);
};
const { draw, emptyState } = createEntryList({ openEntry, reportRate, cost: entry => priceMap.get(entry) ?? 0 });
const { moveSlider, shortRange, closeCal, updateFilters, updateReportFilters, refreshPeriod, resetPeriod } = createControls({
    isLive: () => live, setTime, currentClock, saveDraft, resetPage: () => { limit = 60; renderAll(); }, choosePreset, linkLabel
});
setupExchange({
    host, session, book, setBook, commit, warning, ask, tab, resetTime, setReport, fillForm, setTime, linkLabel, saveDraft
}).then(() => setupUpdates(host, () => !writing && !editing && session.ready, warning));
