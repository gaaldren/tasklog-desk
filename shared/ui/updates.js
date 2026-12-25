import { $, buttonText } from './elements.js';

export async function setupUpdates(host, canRestart, warning) {
    // Older hosts can still use the journal without supporting updates.
    const app = await host('about').catch(() => null);
    if (!app?.version || !app.repo) return;
    const check = $('checkUpdate'), auto = $('autoUpdate'), install = $('installUpdate');
    const status = $('updateStatus'), offer = $('updateOffer');
    const key = 'updates:' + app.repo;
    document.title = app.name;
    $('product').textContent = app.name + ' · ' + app.version;
    $('updates').hidden = false;
    buttonText(check, 'Проверить обновления', 'sync');
    let latest, last = 0;
    try {
        auto.checked = localStorage.getItem(key) === 'on';
        last = Number(localStorage.getItem(key + ':last')) || 0;
    } catch { auto.checked = false; }

    async function checkNow(manual) {
        if (check.disabled) return;
        check.disabled = install.disabled = true;
        last = Date.now();
        try { localStorage.setItem(key + ':last', String(last)); } catch {}
        status.textContent = manual ? 'Проверяем выпуски на GitHub…' : '';
        try {
            const { version } = await host('checkUpdate');
            latest = version;
            status.textContent = '';
            offer.hidden = !version;
            if (version) {
                $('releaseName').textContent = 'Доступна версия ' + version;
                $('releaseNotes').href = 'https://github.com/' + app.repo + '/releases/tag/v' + version;
                if (manual) {
                    offer.scrollIntoView({ block: 'center' });
                    install.focus({ preventScroll: true });
                }
            } else if (manual) status.textContent = 'Установлена последняя версия.';
        } catch (e) {
            if (manual) status.textContent = e.message;
        } finally {
            check.disabled = install.disabled = false;
        }
    }

    check.onclick = () => checkNow(true);
    function daily() {
        if (auto.checked && (last > Date.now() || Date.now() - last >= 86400000)) checkNow(false);
    }
    auto.onchange = () => {
        try { localStorage.setItem(key, auto.checked ? 'on' : 'off'); }
        catch { status.textContent = 'Настройка действует до закрытия окна.'; }
        daily();
    };
    install.onclick = async () => {
        if (!canRestart()) return warning('Завершите редактирование записи перед обновлением.');
        const main = document.querySelector('main');
        main.inert = true;
        buttonText(install, 'Обновление…', 'sync');
        try {
            await host('installUpdate', { version: latest });
        } catch (e) {
            warning(e.message);
        } finally {
            main.inert = false;
            buttonText(install, 'Обновить', 'download');
        }
    };
    buttonText(install, 'Обновить', 'download');
    daily();
    setInterval(daily, 60 * 60 * 1000);
}
