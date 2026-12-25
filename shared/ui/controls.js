import { $, icon, buttonText, make, action, plural } from './elements.js';
import { offset, format, midnight, local } from '../core/time.js';
export function createControls({ isLive, setTime, currentClock, saveDraft, resetPage, choosePreset, linkLabel }) {
    function moveSlider() {
        const b = document.querySelector('#tabs button[aria-pressed=true]'), s = $('slider');
        s.style.width = b.offsetWidth + 'px';
        s.style.transform = 'translateX(' + b.offsetLeft + 'px)';
    }
    const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    const shortNames = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
    const dateAt = d => new Date(d + 'T12:00:00');
    const monthOf = value => {
        const d = dateAt(value);
        return d.getFullYear() * 12 + d.getMonth();
    };
    const firstOf = m => local(new Date(Math.floor(m / 12), m % 12, 1, 12));
    const shiftDay = (d, n) => {
        const a = dateAt(d);
        a.setDate(a.getDate() + n);
        return local(a);
    };
    function shortRange(a, b, alwaysYear = false) {
        if (!a)
            return 'Всё время';
        const month = d => shortNames[Number(d.slice(5, 7)) - 1], day = d => Number(d.slice(8)), year = d => d.slice(0, 4);
        const end = day(b) + ' ' + month(b) + (!alwaysYear && year(b) === year(offset(0)) && year(a) === year(b) ? '' : ' ' + year(b));
        if (a === b)
            return end;
        return day(a) + (monthOf(a) === monthOf(b) ? '' : ' ' + month(a)) + (year(a) === year(b) ? '' : ' ' + year(a)) + ' – ' + end;
    }
    // Only one custom flyout is open at a time. It stays in the active dialog's focus scope.
    let popup = null, anchor = null;
    const cal = $('cal'), options = $('options');
    function closeCal(restore = false) {
        if (!popup)
            return;
        const b = anchor;
        popup.hidden = true;
        popup = null;
        anchor = null;
        b.setAttribute('aria-expanded', 'false');
        if (restore && b.isConnected)
            b.focus({ preventScroll: true });
    }
    function place() {
        if (!popup)
            return;
        const r = anchor.getBoundingClientRect(), width = document.documentElement.clientWidth;
        const w = popup.offsetWidth, h = popup.offsetHeight;
        let x = (popup === cal && cal.classList.contains('range')) ? r.left + r.width / 2 - w / 2 : r.left;
        if (anchor.id === 'day' && !anchor.closest('dialog') || anchor.id === 'statusButton')
            x = r.right - w;
        let y = r.bottom + 8;
        if (y + h > innerHeight - 10 && r.top > h + 18)
            y = r.top - 8 - h;
        popup.style.left = Math.max(10, Math.min(x, width - w - 10)) + 'px';
        popup.style.top = Math.max(10, Math.min(y, innerHeight - h - 10)) + 'px';
    }
    function openFlyout(el, button) {
        if (anchor === button) {
            closeCal(true);
            return false;
        }
        closeCal();
        anchor = button;
        popup = el;
        const host = anchor.closest('dialog') || document.body;
        host.append(el);
        el.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        return true;
    }
    for (const ev of ['pointerdown', 'focusin'])
        document.addEventListener(ev, e => {
            if (popup && !popup.contains(e.target) && !anchor.contains(e.target))
                closeCal();
        });
    document.addEventListener('keydown', e => {
        if (!popup)
            return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeCal(true);
        }
        else if (e.key === 'Tab' && popup === options)
            closeCal(true);
        else if (e.key === 'Tab' && popup === cal) {
            const stops = [...cal.querySelectorAll('button:not(:disabled):not([tabindex="-1"])')];
            if (e.shiftKey && document.activeElement === stops[0] || !e.shiftKey && document.activeElement === stops.at(-1)) {
                e.preventDefault();
                (e.shiftKey ? stops.at(-1) : stops[0]).focus();
            }
        }
    }, true);
    window.addEventListener('scroll', () => { if (popup)
        closeCal(); }, { passive: true });
    $('entryDialog').addEventListener('scroll', place, { passive: true });
    $('entryDialog').addEventListener('close', () => closeCal());
    window.addEventListener('resize', () => { moveSlider(); if (popup === cal)
        buildCalendar();
    else
        place(); });
    new ResizeObserver(moveSlider).observe($('tabs'));
    function selectMenu(id) {
        const sel = $(id), btn = $(id + 'Button');
        btn.setAttribute('aria-controls', 'options');
        btn.onclick = () => {
            if (!openFlyout(options, btn))
                return;
            options.setAttribute('aria-label', id === 'status' ? 'Статус отчёта' : 'Архив отчётов');
            options.style.width = Math.max(id === 'archive' ? 315 : 185, btn.offsetWidth) + 'px';
            options.replaceChildren();
            const list = Array.from(sel.options, (o, i) => {
                const item = action('option', o.text, () => {
                    const change = sel.selectedIndex !== i;
                    sel.selectedIndex = i;
                    closeCal(true);
                    if (change) {
                        sel.dispatchEvent(new Event('input'));
                        sel.dispatchEvent(new Event('change'));
                    }
                });
                item.setAttribute('role', 'option');
                item.id = 'opt' + i;
                item.tabIndex = -1;
                item.setAttribute('aria-selected', o.selected);
                item.replaceChildren(make('span', '', o.text), icon('check'));
                options.append(item);
                return item;
            });
            let pos = Math.max(0, sel.selectedIndex);
            function highlight(i, scroll = true) {
                pos = (i + list.length) % list.length;
                for (const el of list)
                    el.classList.toggle('highlight', el === list[pos]);
                options.setAttribute('aria-activedescendant', list[pos].id);
                if (scroll)
                    list[pos].scrollIntoView({ block: 'nearest' });
            }
            for (const [i, el] of list.entries())
                el.onpointermove = () => highlight(i, false);
            options.onkeydown = e => {
                const indices = { ArrowUp: pos - 1, ArrowDown: pos + 1, Home: 0, End: list.length - 1 };
                if (e.key in indices)
                    highlight(indices[e.key]);
                else if (e.key === 'Enter' || e.key === ' ')
                    list[pos].click();
                else if (e.key.length === 1) {
                    const i = list.findIndex(el => el.textContent.toLowerCase().startsWith(e.key.toLowerCase()));
                    if (i >= 0)
                        highlight(i);
                }
                else
                    return;
                e.preventDefault();
            };
            place();
            options.focus({ preventScroll: true });
            highlight(pos);
        };
        btn.onkeydown = e => {
            if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
                e.preventDefault();
                btn.click();
            }
        };
    }
    let historyMode = 'all';
    const shortcuts = {
        all: 'Всё время', today: 'Сегодня', yesterday: 'Вчера', week: '7 дней', fortnight: '14 дней', month: 'Этот месяц', past: 'Прошлый месяц'
    };
    function datesFor(key) {
        const now = offset(0), start = now.slice(0, 8) + '01';
        return {
            all: ['', ''], today: [now, now], yesterday: [offset(-1), offset(-1)], week: [offset(-6), now], fortnight: [offset(-13), now], month: [start, now], past: [firstOf(monthOf(now) - 1), shiftDay(start, -1)]
        }[key];
    }
    function refreshPeriod() {
        if (historyMode !== 'custom')
            [$('since').value, $('until').value] = datesFor(historyMode);
    }
    function updateFilters() {
        const a = $('since').value, b = $('until').value, st = $('status');
        buttonText($('historyPeriod'), shortRange(a, b), 'calendar', true);
        buttonText($('statusButton'), st.selectedOptions[0].text, 'filter', true);
        $('historyPeriod').classList.toggle('applied', !!a);
        $('statusButton').classList.toggle('applied', !!st.value);
        $('clearSearch').hidden = !$('query').value;
        $('resetFilters').disabled = !a && !b && !st.value && !$('query').value;
    }
    function updateReportFilters() {
        const custom = $('reportPeriod');
        buttonText(custom, custom.getAttribute('aria-pressed') === 'true' ? shortRange($('from').value, $('to').value) : 'Свой период', 'calendar', true);
        buttonText($('archiveButton'), $('archive').selectedOptions[0]?.text || 'Новый отчёт', 'file', true);
    }
    $('clearSearch').onclick = () => {
        $('query').value = '';
        $('query').dispatchEvent(new Event('input'));
        $('query').focus();
    };
    // Range state is provisional until Apply. A second click can be earlier than the first.
    let start = '', end = '', viewMonth = 0, awaitingEnd = false, modeKey = '', oneDay = false, pickerYear = null, pickerColumn = 0;
    const panelCount = () => oneDay || document.documentElement.clientWidth < 760 ? 1 : 2;
    function openCalendar(btn) {
        if (!openFlyout(cal, btn))
            return;
        const history = btn.id === 'historyPeriod';
        oneDay = btn.id === 'day';
        start = oneDay ? btn.value : $(history ? 'since' : 'from').value;
        end = oneDay ? start : $(history ? 'until' : 'to').value;
        awaitingEnd = false;
        pickerYear = null;
        modeKey = history ? historyMode : 'custom';
        viewMonth = monthOf(end || offset(0));
        cal.className = 'popup ' + (oneDay ? 'single' : 'range');
        cal.setAttribute('aria-label', oneDay ? 'Дата работы' : 'Период');
        buildCalendar(end || offset(0));
    }
    function setDates(a, b, mode) {
        const id = anchor.id;
        closeCal(true);
        if (oneDay) {
            $('feedback').textContent = '';
            setTime(a, isLive() ? currentClock().slice(0, 5) : $('endTime').value || currentClock().slice(0, 5), false);
            saveDraft();
        }
        else if (id === 'historyPeriod') {
            historyMode = mode;
            $('since').value = a;
            $('until').value = b;
            resetPage();
        }
        else {
            $('from').value = a;
            $('to').value = b;
            choosePreset(mode === 'fortnight' ? '14' : mode === 'month' ? 'month' : 'custom');
        }
    }
    function selectDay(d) {
        if (oneDay) {
            setDates(d, d, 'custom');
            return;
        }
        if (!awaitingEnd) {
            start = end = d;
            awaitingEnd = true;
        }
        else {
            [start, end] = [start, d].sort();
            awaitingEnd = false;
        }
        modeKey = 'custom';
        paintDates();
    }
    function paintDates(preview) {
        const [a, b] = awaitingEnd && preview ? [start, preview].sort() : [start, end];
        for (const cell of cal.querySelectorAll('[data-date]')) {
            const day = cell.dataset.date, inside = day >= a && day <= b;
            cell.classList.toggle('between', inside);
            cell.classList.toggle('first', day === a);
            cell.classList.toggle('last', day === b);
            cell.setAttribute('aria-pressed', day >= start && day <= end);
        }
        for (const b of cal.querySelectorAll('[data-quick]'))
            b.setAttribute('aria-pressed', b.dataset.quick === modeKey);
        if (!oneDay) {
            $('chosenRange').textContent = a ? shortRange(a, b) : 'Всё время';
            const n = a ? 1 + Math.round((midnight(b) - midnight(a)) / 86400) : 0;
            $('rangeHint').textContent = awaitingEnd && a === b ? 'Укажите конец или примените один день' : n ? n + ' ' + plural(n, ['день', 'дня', 'дней']) : 'Выберите начало периода';
            $('acceptRange').disabled = !start && anchor.id !== 'historyPeriod';
        }
    }
    function moveView(step) {
        if (pickerYear !== null)
            pickerYear += step;
        else
            viewMonth += step;
        buildCalendar(null, step < 0 ? 'prev' : 'next');
    }
    function buildCalendar(focusDate, focusId) {
        const n = panelCount(), current = monthOf(offset(0)), low = 1900 * 12;
        viewMonth = Math.max(low + n - 1, Math.min(current, viewMonth));
        cal.replaceChildren();
        cal.classList.toggle('double', n === 2);
        const body = make('div', 'calBody'), quick = make('div', 'shortcuts'), panels = make('div', 'panels');
        const keys = oneDay ? ['yesterday', 'today'] : Object.keys(shortcuts).filter(k => k !== 'all' || anchor.id === 'historyPeriod');
        for (const k of keys) {
            const b = action('shortcut', shortcuts[k], () => { const [a, b] = datesFor(k); setDates(a, b, k); });
            b.dataset.quick = k;
            if (k === 'today')
                b.id = 'now';
            if (k === 'yesterday')
                b.id = 'yesterday';
            quick.append(b);
        }
        const prev = action('mini', 'Назад', () => moveView(-1), 'left'), next = action('mini', 'Вперёд', () => moveView(1), 'right');
        prev.id = 'prev';
        next.id = 'next';
        next.disabled = pickerYear === null ? viewMonth >= current : pickerYear >= Math.floor(current / 12);
        prev.disabled = pickerYear === null ? viewMonth - n + 1 <= low : pickerYear <= 1900;
        panels.append(prev);
        if (pickerYear !== null) {
            const part = make('div', 'part monthGrid');
            part.append(action('monthTitle', String(pickerYear), () => { pickerYear = null; buildCalendar(end || offset(0)); }));
            const grid = make('div', 'months');
            for (const [i, name] of months.entries()) {
                const m = pickerYear * 12 + i;
                const b = action('monthOption', name, () => {
                    viewMonth = m + n - 1 - pickerColumn;
                    pickerYear = null;
                    buildCalendar(firstOf(m));
                });
                b.disabled = m > current;
                b.setAttribute('aria-pressed', m === viewMonth - n + 1 + pickerColumn);
                grid.append(b);
            }
            part.append(grid);
            panels.append(part);
        }
        else
            for (let col = 0; col < n; col++) {
                const m = viewMonth + col - n + 1, year = Math.floor(m / 12);
                const part = make('div', 'part'), title = action('monthTitle', '', () => {
                    pickerYear = year;
                    pickerColumn = col;
                    buildCalendar();
                });
                buttonText(title, months[m % 12] + ' ' + year, null, true);
                part.append(title);
                const week = make('div', 'week');
                for (const w of ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'])
                    week.append(make('span', '', w));
                week.setAttribute('aria-hidden', 'true');
                part.append(week);
                const grid = make('div', 'days');
                const count = new Date(year, m % 12 + 1, 0).getDate();
                const first = (dateAt(firstOf(m)).getDay() + 6) % 7;
                if (n === 1)
                    grid.style.setProperty('--weeks', Math.ceil((first + count) / 7));
                for (let i = 1; i <= count; i++) {
                    const d = firstOf(m).slice(0, 8) + String(i).padStart(2, '0');
                    const cell = action('date', '', () => selectDay(d));
                    cell.dataset.date = d;
                    cell.tabIndex = -1;
                    cell.append(make('span', '', String(i)));
                    cell.setAttribute('aria-label', format(d));
                    cell.disabled = d > offset(0);
                    if (i === 1)
                        cell.style.gridColumnStart = first + 1;
                    if (i === 1 || (first + i - 1) % 7 === 0)
                        cell.classList.add('beginWeek');
                    if (i === count || (first + i) % 7 === 0)
                        cell.classList.add('endWeek');
                    if (d === offset(0))
                        cell.setAttribute('aria-current', 'date');
                    if ((first + i - 1) % 7 > 4)
                        cell.classList.add('weekend');
                    cell.onpointerenter = () => { if (awaitingEnd && !cell.disabled)
                        paintDates(d); };
                    cell.onfocus = () => {
                        for (const other of cal.querySelectorAll('.date'))
                            other.tabIndex = -1;
                        cell.tabIndex = 0;
                    };
                    grid.append(cell);
                }
                grid.onpointerleave = () => { if (awaitingEnd)
                    paintDates(); };
                part.append(grid);
                panels.append(part);
            }
        panels.append(next);
        body.append(panels, quick);
        cal.append(body);
        if (!oneDay) {
            const foot = make('div', 'calFooter'), selection = make('div', 'selection');
            selection.setAttribute('aria-live', 'polite');
            const current = make('b'), hint = make('small');
            current.id = 'chosenRange';
            hint.id = 'rangeHint';
            selection.append(current, hint);
            const apply = action('primary', 'Применить', () => setDates(start, end, modeKey));
            apply.id = 'acceptRange';
            foot.append(selection, action('pill', 'Отмена', () => closeCal(true)), apply);
            cal.append(foot);
        }
        paintDates();
        place();
        const focused = cal.querySelector('[data-date="' + (focusDate || end || offset(0)) + '"]:not(:disabled)') || cal.querySelector('.date:not(:disabled)');
        if (focused)
            focused.tabIndex = 0;
        const target = focusId && !$(focusId).disabled ? $(focusId) : focused || cal.querySelector('.monthOption[aria-pressed=true]') || cal.querySelector('.monthOption');
        if (target)
            target.focus({ preventScroll: true });
        if (!focusId && cal.scrollHeight > cal.clientHeight)
            cal.scrollTop = 0;
    }
    cal.onkeydown = e => {
        const d = e.target.dataset.date;
        if (!d)
            return;
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
        if (!step && e.key !== 'PageUp' && e.key !== 'PageDown')
            return;
        e.preventDefault();
        const dest = step ? shiftDay(d, step) : firstOf(monthOf(d) + (e.key === 'PageUp' ? -1 : 1));
        if (dest > offset(0) || dest < '1900-01-01')
            return;
        const cell = cal.querySelector('[data-date="' + dest + '"]');
        if (cell)
            cell.focus({ preventScroll: true });
        else {
            viewMonth = monthOf(dest) + (dest < d ? panelCount() - 1 : 0);
            buildCalendar(dest);
        }
        if (awaitingEnd)
            paintDates(dest);
    };
    for (const id of ['day', 'historyPeriod', 'reportPeriod'])
        $(id).onclick = () => openCalendar($(id));
    for (const [id, name] of Object.entries({
        journalTab: 'journal', allTab: 'history', reportTab: 'file', submitEntry: 'plus', print: 'download',
        sendReport: 'send', exportData: 'download', importData: 'sync', restoreFile: 'upload', useBackup: 'history',
        saveRate: 'check', more: 'down', closeEntry: 'x', closeMerge: 'x'
    }))
        buttonText($(id), id.startsWith('close') ? '' : $(id).textContent, name);
    document.querySelectorAll('[data-icon]').forEach(x => x.replaceWith(icon(x.dataset.icon)));
    $('seeAll').append(icon('arrow'));
    for (const summary of document.querySelectorAll('summary'))
        summary.append(icon('down'));
    buttonText($('endToggle'), 'Сейчас · МСК', 'clock', true);
    selectMenu('status');
    selectMenu('archive');
    linkLabel();
    moveSlider();
    document.fonts.ready.then(() => { moveSlider(); $('tabs').classList.add('settled'); });
    return {
        moveSlider, shortRange, closeCal, updateFilters, updateReportFilters, refreshPeriod,
        resetPeriod() { historyMode = 'all'; }
    };
}
