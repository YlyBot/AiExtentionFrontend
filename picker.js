
(() => {
    // TODO: когда на бэкенде появится ограничение, брать значение из /api/me
    let autoAllowed = true;

    const $ = (id) => document.getElementById(id);
    const chipsEl = $('qChips');
    const hintEl = $('pickerHint');
    const toggleEl = $('autoNextToggle');
    const refreshBtn = $('pickerRefresh');
    const clearBtn = $('pickerClear');
    const stopBtn = $('stopAutoBtn');
    const autoRow = $('autoRow');

    if (!chipsEl || !toggleEl) return;

    const selected = new Set();
    let refreshTimer = null;

    function saveSelection() {
        return chrome.storage.local.set({ selectedIdx: Array.from(selected) });
    }

    function updateHint(total) {
        if (!total) {
            hintEl.textContent = 'Вопросов на этой странице не найдено';
        } else if (selected.size === 0) {
            hintEl.textContent = `Ничего не выбрано: решатся все (${total})`;
        } else {
            hintEl.textContent = `Выбрано: ${selected.size} из ${total}`;
        }
        clearBtn.classList.toggle('hidden', selected.size === 0);
    }

    function render(list) {
        chipsEl.innerHTML = '';
        list.forEach(q => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'q-chip';
            chip.textContent = q.num;
            chip.title = q.preview || '';
            chip.dataset.index = String(q.index);
            if (q.type === 'unknown') chip.classList.add('unsupported');
            if (selected.has(q.index)) chip.classList.add('on');

            chip.addEventListener('click', async () => {
                if (selected.has(q.index)) selected.delete(q.index);
                else selected.add(q.index);
                chip.classList.toggle('on', selected.has(q.index));
                updateHint(list.length);
                await saveSelection();
            });

            chipsEl.appendChild(chip);
        });
        updateHint(list.length);
    }

    // Перечитывает вопросы страницы и сбрасывает выбор
    async function refresh() {
        selected.clear();
        await saveSelection();
        let res = null;
        try {
            res = await chrome.runtime.sendMessage({ type: 'getQuestionList' });
        } catch (e) { /* service worker ещё просыпается */ }
        render(res && res.success ? res.questions : []);
    }

    function scheduleRefresh() {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(refresh, 300);
    }

    function setAutoAllowed(v) {
        autoAllowed = !!v;
        toggleEl.disabled = !autoAllowed;
        autoRow.classList.toggle('disabled', !autoAllowed);
        if (!autoAllowed) {
            toggleEl.checked = false;
            chrome.storage.local.set({ autoNext: false });
        }
    }

    // ----- события -----
    toggleEl.addEventListener('change', () => {
        chrome.storage.local.set({ autoNext: autoAllowed && toggleEl.checked });
    });

    refreshBtn.addEventListener('click', refresh);

    clearBtn.addEventListener('click', async () => {
        selected.clear();
        chipsEl.querySelectorAll('.q-chip.on').forEach(c => c.classList.remove('on'));
        updateHint(chipsEl.children.length);
        await saveSelection();
    });

    stopBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'stopAuto' }).catch(() => {});
        stopBtn.disabled = true;
    });

    chrome.runtime.onMessage.addListener((msg) => {
        if (msg.type === 'pageChanged') scheduleRefresh();
        if (msg.type === 'autoState') {
            stopBtn.classList.toggle('hidden', !msg.running);
            stopBtn.disabled = false;
        }
    });

    // вкладка обновилась или пользователь переключился на другую
    chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
        if (info.status === 'complete' && tab.active) scheduleRefresh();
    });
    chrome.tabs.onActivated.addListener(scheduleRefresh);

    chrome.storage.local.get('autoNext').then(({ autoNext }) => {
        toggleEl.checked = !!autoNext;
    });
    refresh();
})();
