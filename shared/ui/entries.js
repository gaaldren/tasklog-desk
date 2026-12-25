import { $, icon, buttonText } from './elements.js';
import { seconds, offset, format, clock, dur } from '../core/time.js';
import { chronological } from '../core/journal.js';
import { money } from '../core/billing.js';
export function createEntryList({ openEntry, reportRate, cost }) {
    function draw(list, target, all = list) {
        const out = $(target);
        out.replaceChildren();
        let prev = '', group;
        const totals = new Map();
        for (const e of all)
            totals.set(e[0], (totals.get(e[0]) || 0) + seconds(e));
        for (const entry of list.slice().sort(chronological)) {
            const [day, text, mins, url] = entry;
            if (day !== prev) {
                const g = document.createElement('div');
                g.className = 'group';
                g.textContent = (target !== 'details' && day === offset(0) ? 'Сегодня, ' : target !== 'details' && day === offset(-1) ? 'Вчера, ' : '') + format(day).replace(/ г\.$/, '');
                if (target !== 'details') {
                    const total = document.createElement('span');
                    total.textContent = dur(totals.get(day));
                    g.append(total);
                }
                out.append(g);
                prev = day;
                if (target === 'details')
                    group = out;
                else {
                    group = document.createElement('div');
                    group.className = 'dayList';
                    out.append(group);
                }
            }
            const row = document.createElement('div');
            row.className = 'entryrow';
            row.onclick = e => { if (!e.target.closest('a,button'))
                button.click(); };
            const button = document.createElement('button');
            button.className = 'openEntry';
            button.setAttribute('aria-haspopup', 'dialog');
            button.entry = entry;
            button.onclick = () => openEntry(entry);
            const description = document.createElement('span');
            description.className = 'excerpt';
            description.textContent = text;
            const time = document.createElement('b');
            time.textContent = dur(seconds(entry));
            button.append(description, time);
            row.append(button);
            if (target === 'details') {
                const print = document.createElement('div');
                print.className = 'printText';
                print.append(description.cloneNode(true), time.cloneNode(true));
                print.firstChild.removeAttribute('class');
                row.append(print);
                if (reportRate()) {
                    const amount = document.createElement('b');
                    amount.className = 'lineAmount';
                    amount.textContent = money(cost(entry));
                    print.append(amount);
                    const screen = amount.cloneNode(true);
                    screen.classList.add('screenAmount');
                    button.append(screen);
                }
            }
            if (url) {
                const link = document.createElement('a');
                link.className = 'result';
                link.href = url;
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                buttonText(link, 'Посмотреть результат', 'external');
                row.append(link);
            }
            const note = document.createElement('small');
            note.className = 'timing';
            if (entry[5]) {
                const display = n => clock(n).slice(0, n % 60 ? 8 : 5);
                note.textContent = display(entry[5].start) + ' — ' + display(entry[5].end) + ' МСК';
            }
            if (target !== 'details' && entry[4]) {
                const sent = document.createElement('span');
                sent.className = 'sent';
                buttonText(sent, 'Отправлено', 'check');
                note.append(sent);
            }
            row.append(note);
            button.append(icon('right'));
            group.append(row);
        }
        if (!list.length)
            emptyState(out, 'За этот период записей нет');
    }
    function emptyState(out, message) {
        const box = document.createElement('div');
        box.className = 'empty';
        buttonText(box, message, 'empty');
        out.replaceChildren(box);
    }
    return { draw, emptyState };
}
