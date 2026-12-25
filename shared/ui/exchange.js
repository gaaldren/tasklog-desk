import { $ } from './elements.js';
import { decode, isDay } from '../core/journal.js';
import { compareBooks, applyChanges } from '../core/merge.js';
import { money } from '../core/billing.js';
export function setupExchange({ host, session, book, setBook, commit, warning, ask, tab, resetTime, setReport, fillForm, setTime, linkLabel, saveDraft }) {
    let mode = 'merge', comparison = null;
    function problem(e) {
        if (!session.ready)
            $('reason').textContent = e.message;
        else
            warning(e.message);
    }
    function displayBook() {
        session.ready = true;
        $('rescue').hidden = true;
        document.querySelector('main').hidden = false;
        document.querySelector('main').inert = false;
        $('rateInput').value = book().hourly ? String(book().hourly / 100).replace('.', ',') : '';
        $('rateMsg').textContent = '';
        setReport('');
    }
    async function init() {
        try {
            const file = await host('load');
            session.stamp = file.stamp;
            session.key = 'journal:' + file.path;
            setBook(await decode(file.data));
            displayBook();
            tab('journal');
            resetTime();
            try {
                const k = session.key + ':minutesDraft', old = session.key + ':' + session.stamp + ':minutesDraft';
                const values = JSON.parse(localStorage.getItem(k) || localStorage.getItem(old));
                if (Array.isArray(values)) {
                    if (values.length === 4) {
                        const n = Number(values[1]) || 0;
                        values.splice(1, 1, Math.floor(n / 60) || '', n % 60 || '');
                    }
                    if (values.length >= 5) {
                        fillForm(values);
                        linkLabel();
                        if (values[5] && isDay(values[5][0]))
                            setTime(values[5][0], values[5][1], false);
                        else
                            resetTime();
                        saveDraft();
                        localStorage.removeItem(old);
                    }
                }
            }
            catch { }
        }
        catch (e) {
            session.ready = false;
            document.querySelector('main').hidden = true;
            $('rescue').hidden = false;
            $('rescueFile').disabled = $('rescueBackup').disabled = !session.stamp;
            problem(e);
        }
    }
    $('exportData').onclick = async () => {
        try {
            if (await host('export', { data: JSON.stringify(book(), null, 2) }))
                warning('Журнал сохранён в отдельный файл.', true);
        }
        catch (e) {
            problem(e);
        }
    };
    function requestFile(kind) { mode = kind; $('importFile').click(); }
    $('importData').onclick = () => requestFile('merge');
    $('restoreFile').onclick = $('rescueFile').onclick = () => requestFile('replace');
    $('useBackup').onclick = $('rescueBackup').onclick = async () => {
        try {
            await restore(await decode((await host('backup')).data));
        }
        catch (e) {
            problem(e);
        }
    };
    $('importFile').onchange = async () => {
        try {
            const file = $('importFile').files[0];
            if (!file)
                return;
            if (file.size > 30000000)
                throw Error('Файл слишком большой для журнала.');
            const incoming = await decode(await file.text());
            if (mode === 'merge')
                showComparison(incoming);
            else
                await restore(incoming);
        }
        catch (e) {
            problem(e);
        }
        finally {
            $('importFile').value = '';
        }
    };
    async function restore(data) {
        const prompt = 'Выбранная копия содержит записей: ' + data.entries.length + ', отчётов: ' + data.reports.length + '. Ставка: ' + money(data.hourly) + '/ч. Текущий журнал будет заменён целиком.';
        if (!await ask('Заменить журнал?', prompt, 'Восстановить'))
            return;
        if (await commit(next => Object.assign(next, data), session.ready ? 'save' : 'recover')) {
            if (!session.ready) {
                tab('journal');
                resetTime();
            }
            displayBook();
            warning('Журнал восстановлен.', true);
        }
    }
    function showComparison(other) {
        comparison = compareBooks(book(), other);
        const { changes, same, older, blocked } = comparison;
        $('changes').replaceChildren();
        $('mergeError').textContent = '';
        const visible = changes;
        $('mergeInfo').textContent = 'Различий: ' + visible.length + ' · Совпадает: ' + same + ' · Устарело: ' + older +
            (blocked ? ' · Защищено архивом: ' + blocked : '');
        for (const c of visible) {
            const line = document.createElement('div'), label = document.createElement('label');
            line.className = 'change';
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.checked = c.checked;
            c.box = box;
            box.onchange = review;
            label.append(box, document.createTextNode(c.title));
            const columns = document.createElement('div');
            columns.className = 'compare';
            for (const [name, value] of [['На компьютере', c.left], ['Из файла', c.right]]) {
                const col = document.createElement('div'), title = document.createElement('b');
                title.textContent = name;
                col.append(title, document.createTextNode(value));
                columns.append(col);
            }
            line.append(label, columns);
            $('changes').append(line);
        }
        $('mergeNote').textContent = visible.length ? 'Отметьте версии из файла, которые хотите принять. Без отметки останется ваша версия. Отправленные отчёты переносятся целиком.' : 'Переносить нечего. Ваш журнал останется без изменений.';
        $('mergeDialog').showModal();
        $('changes').scrollTop = 0;
        review();
    }
    function picked() { return comparison.changes.filter(c => c.box?.checked); }
    function review() {
        const selection = picked();
        $('applyMerge').disabled = !selection.length;
        $('applyMerge').textContent = selection.length ? 'Применить · ' + selection.length : 'Применить';
        $('mergeError').textContent = '';
        if (selection.length)
            try {
                applyChanges(structuredClone(book()), selection);
            }
            catch (e) {
                $('mergeError').textContent = e.message + ' Измените выбор.';
                $('applyMerge').disabled = true;
            }
    }
    $('closeMerge').onclick = $('cancelMerge').onclick = () => $('mergeDialog').close();
    $('applyMerge').onclick = async () => {
        const selection = picked();
        if (!selection.length)
            return;
        if (await commit(next => applyChanges(next, selection))) {
            $('mergeDialog').close();
            displayBook();
            warning('Журнал обновлён. Принято изменений: ' + selection.length + '. Предыдущая версия сохранена.', true);
        }
    };
    return init();
}
