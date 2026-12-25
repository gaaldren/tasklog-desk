export const $ = id => document.getElementById(id);
// A single local set of line icons, shared by controls and dialogs.
const strokes = {
    journal: 'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM9 3v18m3-13h5m-5 4h3',
    history: 'M3 5v5h5M3.3 10A9 9 0 1 1 4 16m8-9v5l3 2',
    file: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Zm0 0v6h6M8 13h8m-8 4h5',
    clock: 'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l3 2',
    calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2Zm2-2v4m10-4v4M3 10h18M8 14h.5m3.3 0h.5m3.3 0h.5M8 17.5h.5m3.3 0h.5',
    link: 'M10 13.5a4.5 4.5 0 0 0 6.7.3l3-3a4.6 4.6 0 0 0-6.5-6.5l-1.7 1.8m1.9 4.3a4.5 4.5 0 0 0-6.7-.3l-3 3a4.6 4.6 0 0 0 6.5 6.5l1.7-1.8',
    search: 'M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0Zm12 5 6 6',
    filter: 'M3 6h18M6 12h12m-9 6h6', reset: 'M4 4v6h6M4 10a8.3 8.3 0 1 1 .8 6',
    left: 'm14.5 6-6 6 6 6', right: 'm9.5 6 6 6-6 6', down: 'm6 9 6 6 6-6', arrow: 'M4 12h16m-6-6 6 6-6 6',
    plus: 'M5 12h14M12 5v14', x: 'M6 6l12 12M6 18 18 6', check: 'm4.5 12.5 5 5L20 6.5',
    sync: 'M3 9a9 9 0 0 1 15-3l3 3m0-6v6h-6m6 6a9 9 0 0 1-15 3l-3-3m0 6v-6h6',
    rate: 'M8 21V4h6a4.7 4.7 0 0 1 0 9.4H5m0 4h10',
    empty: 'M3 13 6 5q.4-1 2-1h8q1.6 0 2 1l3 8v5q0 2-2 2H5q-2 0-2-2Zm0 0h5l1.5 3h5l1.5-3h5',
    download: 'M4 15v4q0 1 2 1h12q2 0 2-1v-4M12 3v12m-5-5 5 5 5-5',
    upload: 'M4 15v4q0 1 2 1h12q2 0 2-1v-4M12 15V3m-5 5 5-5 5 5',
    external: 'M14 4h6v6m0-6L10 14m0-9H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4',
    edit: 'm4 16 12-12q1.5-1.5 3 0l1 1q1.5 1.5 0 3L8 20l-5 1Zm10-10 4 4',
    trash: 'M3 6h18M9 6V3h6v3m-10 0 1 13q0 2 2 2h8q2 0 2-2l1-13m-9 5v5m4-5v5',
    send: 'M21 3 3 10l8 3 3 8Zm0 0L11 13'
};
function icon(name) {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon i-' + name);
    p.setAttribute('d', strokes[name]);
    svg.append(p);
    return svg;
}
function buttonText(el, text, name, arrow = false) {
    const span = document.createElement('span');
    span.textContent = text;
    el.replaceChildren();
    if (name)
        el.append(icon(name));
    el.append(span);
    if (arrow)
        el.append(icon('down'));
}
function make(tag, cls = '', label = '') {
    const e = document.createElement(tag);
    e.className = cls;
    e.textContent = label;
    return e;
}
function action(cls, label, handler, ico) {
    const b = make('button', cls);
    b.type = 'button';
    b.onclick = handler;
    if (ico) {
        b.append(icon(ico));
        b.setAttribute('aria-label', label);
    }
    else
        b.textContent = label;
    return b;
}
function plural(n, forms) {
    return forms[n % 100 > 10 && n % 100 < 15 ? 2 : n % 10 === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 ? 1 : 2];
}
export { icon, buttonText, make, action, plural };
