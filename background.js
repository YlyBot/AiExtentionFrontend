const BACKEND_URL = 'http://194.5.79.12';
// const BACKEND_URL = 'https://localhost:7042';
// const BACKEND_URL = 'https://ai-extention.vercel.app';
const SOLVE_URL = `${BACKEND_URL}/api/solve-question`;
const AUTH_URL = `${BACKEND_URL}/api/auth`;
const NOTIF_URL = `${BACKEND_URL}/api/notification`;
const REQUEST_TIMEOUT_MS = 180000;

const CLIENT_VERSION = 1;

class AuthError extends Error {}

console.log("🚀 YAI'ly: Service Worker запущен");

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'pollNow') {
        pollNotifications({ fromPanel: true }).catch(() => {});
        sendResponse({ success: true });
        return true;
    }
    if (message.type === 'autoAnswer') {
        handleAutoAnswer(sendResponse);
        return true;
    }
    if (message.type === 'getQuestionList') {
        handleGetQuestionList(sendResponse);
        return true;
    }
    if (message.type === 'stopAuto') {
        stopRequested = true;
        sendResponse({ success: true });
        return true;
    }
    if (message.type === 'login') {
        handleLogin(message, sendResponse);
        return true;
    }
    if (message.type === 'register') {
        handleRegister(message, sendResponse);
        return true;
    }
    if (message.type === 'getMe') {
        handleGetMe(sendResponse);
        return true;
    }
    if (message.type === 'openAdmin') {
        chrome.tabs.create({ url: `${BACKEND_URL}/admin.html` });
        sendResponse({ success: true });
        return true;
    }
    if (message.type === 'confirmEmail') {
        handleConfirmEmail(message, sendResponse);
        return true;
    }
    if (message.type === 'resendCode') {
        handleResendCode(message, sendResponse);
        return true;
    }
    if (message.type === 'logout') {
        handleLogout(sendResponse);
        return true;
    }
    if (message.type === 'updateProfile') {
        callMe('profile', 'PUT', {
            name: message.name,
            surname: message.surname,
            age: message.age
        }).then(sendResponse);
        return true;
    }
    if (message.type === 'requestPasswordChange') {
        callMe('password/request-change', 'POST', {
            currentPassword: message.currentPassword,
            newPassword: message.newPassword
        }).then(sendResponse);
        return true;
    }
    if (message.type === 'confirmPasswordChange') {
        callMe('password/confirm', 'POST', { code: message.code }).then(sendResponse);
        return true;
    }
    if (message.type === 'getNotifications') {
        callApi(NOTIF_URL, 'GET').then(sendResponse);
        return true;
    }
    if (message.type === 'requestLimitsExpansion') {
        callApi(`${BACKEND_URL}/api/tester/expansion-limits`, 'POST').then(sendResponse);
        return true;
    }
    if (message.type === 'markNotificationRead') {
        callApi(`${NOTIF_URL}/${message.id}/read`, 'PATCH').then(sendResponse);
        return true;
    }
    if (message.type === 'archiveNotification') {
        callApi(`${NOTIF_URL}/${message.id}/archive`, 'PATCH').then(sendResponse);
        return true;
    }
    if (message.type === 'archiveAllNotifications') {
        callApi(`${NOTIF_URL}/archive-all`, 'PATCH').then(sendResponse);
        return true;
    }
    });

// Проверка срока токена без обращения к серверу
function isTokenExpired(token) {
    try {
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        return payload.exp * 1000 < Date.now();
    } catch {
        return true;
    }
}

// ========== ЗАПРОС К БЭКЕНДУ ==========
async function solveUnit(unit, onItem, onQuestion, isRetry = false) {
    const { token } = await chrome.storage.local.get('token');
    if (!token || isTokenExpired(token)) throw new AuthError('expired');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let received = 0;

    // снимок условия+вариантов для этого блока; приходит первым в стриме
    let currentQuestion = { text: '', options: [] };

    try {
        const response = await fetch(SOLVE_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                clientVersion: CLIENT_VERSION,
                index: unit.index,
                html: unit.html
            }),
            signal: controller.signal
        });

        if (response.status === 401) {
            console.warn('401 от бэкенда. WWW-Authenticate:',
                response.headers.get('www-authenticate'),
                '| redirected:', response.redirected,
                '| url:', response.url);
            throw new AuthError('rejected');
        }
        if (response.status === 403) throw new AuthError('blocked');
        if (response.status === 402) throw new AuthError('limit');

        if (!response.ok) {
            console.warn(`⚠️ Вопрос ${unit.index}: бэкенд вернул ${response.status}`);
            if (response.status >= 500 && !isRetry) {
                return await solveUnit(unit, onItem, onQuestion, true);
            }
            return null;
        }

        let result = { supported: true, message: '' };

        const handleLine = async (line) => {
            if (!line.trim()) return;
            const msg = JSON.parse(line);

            if (msg.type === 'question') {
            currentQuestion = {
                text: msg.text || '',
                options: Array.isArray(msg.options) ? msg.options : [],
                items: Array.isArray(msg.items) ? msg.items : [],
                images: Array.isArray(msg.images) ? msg.images : [],
                optionImages: Array.isArray(msg.optionImages) ? msg.optionImages : []
            };
            if (onQuestion) await onQuestion(currentQuestion);
            } else if (msg.type === 'item') {
                received++;
                // прикладываем снимок к пункту — дальше он идёт в буфер экспорта
                await onItem({ ...msg, question: currentQuestion });
            } else if (msg.type === 'unsupported') {
                result = { supported: false, message: msg.message };
            } else if (msg.type === 'error') {
                if (msg.code === 'limit') throw new AuthError('limit');
                received++;
                await onItem({ label: unit.index, text: msg.message || 'ошибка сервера', ok: false, actions: [], question: currentQuestion });
            }
        };

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop();
            for (const line of lines) await handleLine(line);
        }
        await handleLine(buffer);

        return result;
    } catch (err) {
        if (err instanceof AuthError) throw err;
        console.warn(`⚠️ Вопрос ${unit.index}: ошибка запроса -`, err.message);
        if (!isRetry && received === 0) return await solveUnit(unit, onItem, onQuestion, true);
        return null;
    } finally {
        clearTimeout(timer);
    }
}

// ========== АВТООТВЕТ ==========
function notifyPanel(payload) {
    chrome.runtime.sendMessage({ type: 'progress', ...payload }).catch(() => {});
}

const ICON_URL = "for_notifications.png"

function showNotification({ title, message, id, onClick }) {
    chrome.notifications.create(
        id || `yai-${Date.now()}`,
        {
            type: 'basic',
            iconUrl: chrome.runtime.getURL(ICON_URL),
            title: title || "YAI'ly",
            message: message || '',
            priority: 1,          // -2..2; 1 = показывать ~7 сек
            requireInteraction: false
        },
        (notifId) => {
            if (chrome.runtime.lastError) {
                console.warn('Notification failed:', chrome.runtime.lastError.message);
                return;
            }
            if (onClick) notificationClickHandlers.set(notifId, onClick);
        }
    );
}

const notificationClickHandlers = new Map();

chrome.notifications.onClicked.addListener((notifId) => {
    const handler = notificationClickHandlers.get(notifId);
    notificationClickHandlers.delete(notifId);
    if (handler) handler();
    else chrome.sidePanel.open({ windowId: -1 }).catch(() => {});
    chrome.notifications.clear(notifId);
});

// Сколько запросов к бэкенду идёт одновременно
const CONCURRENCY = 4;

async function runPool(tasks, limit) {
    let next = 0;
    let stopError = null;

    async function worker() {
        while (next < tasks.length && !stopError && !stopRequested) {
            const i = next++;
            try {
                await tasks[i]();
            } catch (err) {
                if (err instanceof AuthError) stopError = err;
                else console.error('Ошибка задачи:', err);
            }
        }
    }

    await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
    if (stopError) throw stopError;
}

// ========== АВТОТЕСТ / ВЫБОР ВОПРОСОВ ==========

let stopRequested = false;
let autoRunning = false;
let exportBuffer = []; 

const MAX_PAGES = 100;        // защита от бесконечного цикла
const PAGE_SETTLE_MS = 800;   // пауза после загрузки новой страницы
const NAV_TIMEOUT_MS = 30000; // сколько ждём загрузку следующей страницы

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function broadcast(msg) {
    chrome.runtime.sendMessage(msg).catch(() => {});
}

// Ждёт, пока вкладка начнёт и закончит загрузку. Ставится ДО клика.
function waitForNavigation(tabId) {
    let cleanup = () => {};
    const promise = new Promise((resolve) => {
        let started = false;
        const timer = setTimeout(() => { cleanup(); resolve(false); }, NAV_TIMEOUT_MS);
        const onUpdated = (id, info) => {
            if (id !== tabId) return;
            if (info.status === 'loading') started = true;
            if (info.status === 'complete' && started) { cleanup(); resolve(true); }
        };
        cleanup = () => {
            clearTimeout(timer);
            chrome.tabs.onUpdated.removeListener(onUpdated);
        };
        chrome.tabs.onUpdated.addListener(onUpdated);
    });
    return { promise, cancel: () => cleanup() };
}

// Нажимает Следующая страница.
async function goToNextPage(tabId) {
    const nav = waitForNavigation(tabId);
    let res = null;
    try {
        const r = await chrome.scripting.executeScript({ target: { tabId }, func: clickNextPage });
        res = r[0] && r[0].result;
    } catch (e) {
    }

    if (res && !res.ok) {
        nav.cancel();
        return { ok: false, last: !!res.last, reason: res.reason };
    }

    const loaded = await nav.promise;
    if (!loaded) return { ok: false, reason: 'Следующая страница не загрузилась за 30 секунд' };
    await sleep(PAGE_SETTLE_MS);
    return { ok: true };
}

// Список вопросов текущей страницы для панели выбора
async function handleGetQuestionList(sendResponse) {
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab) { sendResponse({ success: false, questions: [] }); return; }

        const r = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: getUnitsFromPage
        });
        const units = (r[0] && r[0].result) || [];

        sendResponse({
            success: true,
            questions: units.map(u => ({
                index: u.index,
                num: u.num,
                type: u.type,
                preview: u.preview
            }))
        });
    } catch (err) {
        // не страница Moodle / нет доступа к вкладке
        sendResponse({ success: false, questions: [] });
    }
}

// Решает одну страницу. onlyIdx - массив индексов вопросов или null = все.
// Возвращает { filled, total, empty? }
async function solvePage(tab, page, onlyIdx, announceStart) {
    const note = (p) => notifyPanel(
        p.kind === 'result' && page > 1 ? { ...p, question: `стр.${page} · ${p.question}` } : p
    );

    const r = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: getUnitsFromPage
    });

    let units = (r[0] && r[0].result) || [];
    console.log(`▶ стр.${page}: вопросов найдено:`, units.length);

    if (!units.length) return { filled: 0, total: 0, empty: true };

    if (onlyIdx) {
        units = units.filter(u => onlyIdx.includes(u.index));
        if (!units.length) return { filled: 0, total: 0, empty: true, noSelected: true };
    }

    const total = units.reduce((sum, u) => sum + u.weight, 0);
    if (announceStart) notifyPanel({ kind: 'start', total: total });

    let filled = 0;

    const tasks = units.map(unit => async () => {
    const onItem = async (item) => {
        let ok = item.ok && item.actions.length > 0;
        let text = item.text;

        if (ok) {
            const res = await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                func: applyActions,
                args: [item.actions]
            });
            if (!res[0].result.every(Boolean)) {
                ok = false;
                text += ' (не удалось вставить)';
            }
        }

        if (ok) filled++;

        const q = item.question || { text: '', options: [], items: [] };
        const sub = (q.items || []).find(x => x.label === item.label);

        exportBuffer.push({
        page,
        questionNum: unit.num,
        label: item.label || unit.num,
        condition: q.text || '',
        subContext: sub?.context || extractContextFromDisplay(text),
        options: (sub?.options?.length ? sub.options : (q.options || [])),
        images: q.images || [],
        optionImages: q.optionImages || [],
        chosen: item.chosenText || text,
        displayText: text,
        ok
    });

        note({ kind: 'result', question: item.label, status: ok ? '✅' : '❌', answer: text });
    };

        const data = await solveUnit(unit, onItem, null);
        if (!data) {
            note({ kind: 'result', question: unit.index, status: '❌', answer: 'нет ответа от бэкенда' });
        } else if (!data.supported) {
            note({
                kind: 'result',
                question: unit.index,
                status: '❌',
                answer: data.message || 'тип вопроса пока не поддерживается'
            });
        }
    });

    await runPool(tasks, CONCURRENCY);
    return { filled, total };
}

async function handleAutoAnswer(sendResponse) {
    if (autoRunning) {
        sendResponse({ success: false, message: 'Решение уже выполняется' });
        return;
    }
    autoRunning = true;
    stopRequested = false;
    exportBuffer = []; 
    broadcast({ type: 'autoState', running: true });

    try {
        // настройки из боковой панели (picker.js)
        const stored = await chrome.storage.local.get(['autoNext', 'selectedIdx']);
        const autoNext = !!stored.autoNext;
        let only = Array.isArray(stored.selectedIdx) && stored.selectedIdx.length ? stored.selectedIdx : null;

        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        console.log('▶ 1. вкладка:', tab?.id, tab?.url, '| автотест:', autoNext, '| выбрано:', only);
        if (!tab) {
            sendResponse({ success: false, message: 'Не найдена активная вкладка' });
            return;
        }

        let page = 1;
        let totalFilled = 0;
        let totalAll = 0;
        let stopReason = '';

        while (true) {
            const r = await solvePage(tab, page, only, page === 1);

            if (r.empty) {
                if (page === 1) {
                    sendResponse({
                        success: false,
                        message: r.noSelected ? 'Выбранные вопросы не найдены на странице' : 'Нет вопросов на странице'
                    });
                    return;
                }
                stopReason = `На странице ${page} вопросов нет, остановился`;
                break;
            }

            totalFilled += r.filled;
            totalAll += r.total;

            if (!autoNext) break;

            if (stopRequested) { stopReason = 'Остановлено вручную'; break; }
            if (r.filled === 0) {
                stopReason = `На странице ${page} ничего не проставлено, дальше не иду`;
                break;
            }
            if (page >= MAX_PAGES) { stopReason = `Достигнут лимит ${MAX_PAGES} страниц`; break; }

            const next = await goToNextPage(tab.id);
            if (!next.ok) {
                stopReason = next.reason || 'Не удалось перейти на следующую страницу';
                break;
            }

            const cur = await chrome.tabs.get(tab.id).catch(() => null);
            if (cur && /summary\.php|review\.php/.test(cur.url || '')) {
                stopReason = 'Открылась страница завершения теста, остановился';
                break;
            }

            page++;
            only = null; // выбор вопросов действует только на первой странице
            notifyPanel({ kind: 'result', question: `стр.${page}`, status: '➡️', answer: 'перешёл на следующую страницу' });
            broadcast({ type: 'pageChanged' });
        }
        
        if (exportBuffer.length > 0) {
            await chrome.storage.local.set({
                lastExport: {
                    date: new Date().toISOString(),
                    url: tab.url || '',
                    items: exportBuffer
                }
            });
            broadcast({ type: 'exportReady', count: exportBuffer.length });

            const errors = exportBuffer.filter(i => !i.ok).length;
            showNotification({
                title: totalFilled > 0 ? '✅ Тест решён' : '⚠️ Тест завершён',
                message: totalFilled > 0
                    ? `Проставлено ${totalFilled} из ${totalAll}` +
                    (errors ? `, с ошибками: ${errors}` : '')
                    : 'Ничего не удалось проставить'
            });
        }

        sendResponse({
            success: totalFilled > 0,
            message: `Готово: проставлено ${totalFilled} из ${totalAll}` +
                (autoNext ? `, страниц: ${page}` : '') +
                (stopReason ? `. ${stopReason}` : '')
        });
    } catch (err) {
        if (err instanceof AuthError) {
            if (err.message === 'expired') {
                await chrome.storage.local.remove('token');
                sendResponse({ success: false, authRequired: true, message: 'Сессия истекла, войди заново' });
            } else if (err.message === 'blocked') {
                await chrome.storage.local.remove('token');
                sendResponse({ success: false, authRequired: true, message: 'Аккаунт заблокирован' });
            } else if (err.message === 'limit') {
                sendResponse({ success: false, message: 'Лимит токенов или лимит заданий исчерпан. Обратись к администратору' });
            } else {
                sendResponse({
                    success: false,
                    message: 'Сервер вернул 401, хотя токен не истёк. Смотри консоль service worker и настройки JWT / редирект на https'
                });
            }
            return;
        }
        console.error('AutoAnswer ошибка:', err);
        sendResponse({ success: false, message: `Ошибка: ${err.message}` });
    } finally {
        autoRunning = false;
        broadcast({ type: 'autoState', running: false });
        broadcast({ type: 'pageChanged' });
    }
}   
// ========== НАСТРОЙКИ АККАУНТА ==========

function extractMessage(text, fallback) {
    if (!text) return fallback;
    try {
        const data = JSON.parse(text);
        if (typeof data === 'string') return data;
        return data.message || data.detail || data.title || fallback;
    } catch {
        return text;
    }
}

async function callMe(path, method, body) {
    try {
        const { token } = await chrome.storage.local.get('token');

        if (!token || isTokenExpired(token)) {
            await chrome.storage.local.remove('token');
            return { success: false, authRequired: true, message: 'Сессия истекла, войди заново' };
        }

        const response = await fetch(`${BACKEND_URL}/api/me/${path}`, {
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(body)
        });

        if (response.status === 401) {
            await chrome.storage.local.remove('token');
            return { success: false, authRequired: true, message: 'Сессия истекла, войди заново' };
        }

        const text = await response.text().catch(() => '');
        const fallback = response.ok ? 'Готово' : `Ошибка сервера (${response.status})`;
        return { success: response.ok, message: extractMessage(text, fallback) };
    } catch (err) {
        console.warn('Ошибка запроса к /api/me:', err);
        return { success: false, message: 'Не удалось связаться с сервером' };
    }
}

async function callApi(url, method, body) {
    try {
        const { token } = await chrome.storage.local.get('token');

        if (!token || isTokenExpired(token)) {
            await chrome.storage.local.remove('token');
            return { success: false, authRequired: true, message: 'Сессия истекла, войди заново' };
        }

        const response = await fetch(url, {
            method,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: body !== undefined ? JSON.stringify(body) : undefined
        });

        if (response.status === 401) {
            await chrome.storage.local.remove('token');
            return { success: false, authRequired: true, message: 'Сессия истекла, войди заново' };
        }

        if (response.status === 204) return { success: true };

        const text = await response.text().catch(() => '');

        if (!response.ok) {
            return { success: false, message: extractMessage(text, `Ошибка сервера (${response.status})`) };
        }

        let data = null;
        if (text) {
            try { data = JSON.parse(text); } catch { data = text; }
        }
        return { success: true, data };
    } catch (err) {
        console.warn('Ошибка запроса к API:', err);
        return { success: false, message: 'Не удалось связаться с сервером' };
    }
}

// ========== ВХОД / РЕГИСТРАЦИЯ ==========

// Данные текущего пользователя имя, роль, остаток токенов
async function handleGetMe(sendResponse) {
    try {
        const { token } = await chrome.storage.local.get('token');

        if (!token || isTokenExpired(token)) {
            await chrome.storage.local.remove('token');
            sendResponse({ success: false, authRequired: true, message: 'Сессия истекла, войди заново' });
            return;
        }

        const response = await fetch(`${BACKEND_URL}/api/me`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        if (response.status === 401) {
            await chrome.storage.local.remove('token');
            sendResponse({ success: false, authRequired: true, message: 'Сессия истекла, войди заново' });
            return;
        }

        if (response.status === 403) {
            const data = await response.json().catch(() => ({}));
            await chrome.storage.local.remove('token');
            sendResponse({
                success: false,
                authRequired: true,
                message: 'Аккаунт заблокирован' + (data.reason ? `: ${data.reason}` : '')
            });
            return;
        }

        if (!response.ok) {
            sendResponse({ success: false, message: `Ошибка сервера (${response.status})` });
            return;
        }

        sendResponse({ success: true, me: await response.json() });
    } catch (err) {
        console.warn('Ошибка getMe:', err);
        sendResponse({ success: false, message: 'Не удалось связаться с сервером' });
    }
}

async function handleLogin({ login, password }, sendResponse) {
    try {
        const response = await fetch(`${AUTH_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ login, password })
        });

        if (response.status === 401) {
            sendResponse({ success: false, message: 'Неверные данные для входа или аккаунт заблокирован' });
            return;
        }
        if (!response.ok) {
            sendResponse({ success: false, message: `Ошибка сервера (${response.status})` });
            return;
        }

        const data = await response.json();
        await chrome.storage.local.set({ token: data.token, login });
        sendResponse({ success: true });
        await chrome.storage.session.remove('knownIds');
        startPolling(); 

    } catch (err) {
        console.warn('Ошибка входа:', err);
        sendResponse({ success: false, message: 'Не удалось связаться с сервером' });
    }
}

async function handleLogout(sendResponse) {
    try {
        const { token } = await chrome.storage.local.get('token');

        // сообщаем серверу, чтобы он сменил SecurityStamp
        if (token && !isTokenExpired(token)) {
            await fetch(`${AUTH_URL}/unauth`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
        }
    } catch (err) {
        console.warn('Ошибка выхода на сервере:', err);
    }

    await chrome.storage.local.remove('token');

    stopPolling();
    await chrome.storage.session.remove('knownIds');    

    sendResponse({ success: true });
}

async function handleRegister({ login, password, email, name, surname, age }, sendResponse) {
    try {
        const response = await fetch(`${AUTH_URL}/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                login, password, email, name,
                surname: surname || null,
                age: Number(age)
            })
        });

        if (!response.ok) {
            sendResponse({
                success: false,
                message: 'Не удалось зарегистрироваться (возможно, логин или email заняты, или поля заполнены неверно)'
            });
            return;
        }

        const data = await response.json();
        await chrome.storage.local.set({ pendingUserId: data.userId, pendingEmail: email });
        sendResponse({ success: true, userId: data.userId });
    } catch (err) {
        console.warn('Ошибка регистрации:', err);
        sendResponse({ success: false, message: 'Не удалось связаться с сервером' });
    }
}

async function handleConfirmEmail({ userId, code }, sendResponse) {
    try {
        const response = await fetch(`${AUTH_URL}/confirm-email`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId, code })
        });

        if (response.ok) {
            await chrome.storage.local.remove(['pendingUserId', 'pendingEmail']);
            sendResponse({ success: true, message: 'Почта подтверждена, теперь войди' });
            return;
        }

        const text = await response.text().catch(() => '');
        sendResponse({ success: false, message: text || 'Неверный или истёкший код' });
    } catch (err) {
        console.warn('Ошибка подтверждения почты:', err);
        sendResponse({ success: false, message: 'Не удалось связаться с сервером' });
    }
}

async function handleResendCode({ userId }, sendResponse) {
    try {
        const response = await fetch(`${AUTH_URL}/resend-code/${userId}`, { method: 'POST' });

        if (response.ok) {
            sendResponse({ success: true, message: 'Код отправлен повторно' });
            return;
        }

        const text = await response.text().catch(() => '');
        sendResponse({ success: false, message: text || 'Повторная отправка недоступна (подожди минуту)' });
    } catch (err) {
        console.warn('Ошибка повторной отправки кода:', err);
        sendResponse({ success: false, message: 'Не удалось связаться с сервером' });
    }
}

// ========== ФУНКЦИИ, КОТОРЫЕ ВЫПОЛНЯЮТСЯ НА СТРАНИЦЕ ==========

function getUnitsFromPage() {
    const clean = (s) => String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    const blocks = document.querySelectorAll('.que:not(.description):not(.informationitem)');

    if (blocks.length > 0) {
        return Array.from(blocks).map((b, i) => {
            const qno = b.querySelector('.rui-qno, .qno');
            const textEl = b.querySelector('.qtext') || b.querySelector('.formulation');
            const gaps = b.querySelectorAll('.subquestion').length
                || b.querySelectorAll('.answer select').length
                || b.querySelectorAll('.qtext select').length
                || b.querySelectorAll('fieldset.answer').length
                || 1;

            return {
                index: i + 1,
                num: qno ? clean(qno.textContent) : String(i + 1),
                type: Array.from(b.classList).find(c => c !== 'que') || 'unknown',
                preview: textEl ? clean(textEl.innerText).slice(0, 90) : '',
                weight: gaps,
                html: b.outerHTML
            };
        });
    }

    // ---------- Лекция (mod/lesson): блоков .que нет ----------
    const form = document.querySelector('form[action*="mod/lesson/continue.php"]')
        || document.querySelector('#id_pageheader')?.closest('form');
    if (!form) return [];

    const textEl = document.querySelector('#id_pageheadercontainer .contents');
    if (!textEl) return [];

    const wrap = document.createElement('div');
    wrap.className = 'lesson-page';

    const textBox = document.createElement('div');
    textBox.className = 'lesson-text';
    textBox.innerHTML = textEl.innerHTML;
    wrap.appendChild(textBox);
    wrap.appendChild(form.cloneNode(true));

    return [{
        index: 1,
        num: '1',
        type: 'lesson',
        preview: clean(textEl.innerText).slice(0, 90),
        weight: form.querySelectorAll('select[name^="response["]').length || 1,
        html: wrap.outerHTML
    }];
}

function applyActions(actions) {
    return actions.map(a => {
        const el = document.querySelector(a.selector);
        if (!el) return false;

        // нажать радиокнопка, кнопка
        if (a.op === 'click') {
            el.click();
            if (el.type === 'radio') {
                el.checked = true;
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }
            return true;
        }

        // отметить чекбокс
        if (a.op === 'check') {
            if (!el.checked) el.click();
            return true;
        }

        if (a.op === 'setValue' || a.op === 'selectValue') {
            el.value = a.value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return el.tagName === 'SELECT' ? el.value === String(a.value) : true;
        }

        return false;
    });
}

function extractContextFromDisplay(displayText) {
    if (!displayText) return '';
    const idx = displayText.lastIndexOf(' → ');
    return idx > 0 ? displayText.slice(0, idx) : '';
}

// Нажимает Следующая страница
function clickNextPage() {
    const form = document.querySelector('#responseform, form[action*="processattempt.php"]');
    if (!form) return { ok: false, reason: 'Форма теста не найдена, автотест работает только в quiz' };

    // Moodle ставит nextpage = -1 на последней странице (там кнопка «Закончить попытку»)
    const nextPage = form.querySelector('input[name="nextpage"]');
    if (nextPage && nextPage.value === '-1') {
        return { ok: false, last: true, reason: 'Это последняя страница, «Закончить попытку» не нажимаю' };
    }

    const FINISH = /закончить|завершить|finish|submit all|отправить всё|отправить все|сдать/i;
    const PREV = /пред|prev|back|назад/i;
    const NEXT = /следующ|далее|дальше|вперёд|вперед|next|continue|продолж/i;
    const label = (el) => String(el.value || el.textContent || '').replace(/\s+/g, ' ').trim();

    const candidates = Array.from(form.querySelectorAll(
        'input[type="submit"], button[type="submit"], button:not([type])'
    )).filter(el => !el.disabled && el.name !== 'previous');

    let btn = candidates.find(el => el.name === 'next' && !FINISH.test(label(el)));
    if (!btn) {
        btn = candidates.find(el =>
            NEXT.test(label(el)) && !FINISH.test(label(el)) && !PREV.test(label(el)));
    }
    if (!btn) return { ok: false, reason: 'Кнопка «Следующая страница» не найдена' };

    btn.click();
    return { ok: true, label: label(btn) };
}


// Фоновый опрос уведомлений
// ========== УВЕДОМЛЕНИЯ: ФОНОВЫЙ ОПРОС ==========

const POLL_ALARM = 'notif-poll';

// ---- хранилище known ids между пробуждениями SW ----
async function loadKnownIds() {
    const { knownIds } = await chrome.storage.session.get('knownIds');
    return new Set(knownIds || []);
}

async function saveKnownIds(set) {
    await chrome.storage.session.set({ knownIds: Array.from(set) });
}

// ---- открыть боковую панель (sidePanel.open требует реальный windowId) ----
async function openSidePanel() {
    try {
        const win = await chrome.windows.getCurrent();
        if (win?.id != null) {
            await chrome.sidePanel.open({ windowId: win.id });
        }
    } catch (e) {
        console.warn('sidePanel.open failed:', e?.message || e);
    }
}

// ---- опрос ----
async function pollNotifications({ fromPanel = false } = {}) {
    const { token } = await chrome.storage.local.get('token');
    if (!token || isTokenExpired(token)) return;

    let resp;
    try {
        resp = await callApi(NOTIF_URL, 'GET');
    } catch (err) {
        return;
    }
    if (!resp?.success || !Array.isArray(resp.data)) return;

    const known = await loadKnownIds();
    const fresh = resp.data.filter(n => !known.has(n.id) && !n.isRead);

    // Первый запуск сессии: запоминаем всё, что есть, и НЕ спамим.
    // Исключение — если poll запущен из панели (пользователь сам её открыл
    // и ждёт увидеть новое): тогда показываем непрочитанные.
    if (known.size === 0) {
        resp.data.forEach(n => known.add(n.id));
        await saveKnownIds(known);
        if (!fromPanel) return;
        // из панели: fresh пересчитываем уже без учёта known
        const unread = resp.data.filter(n => !n.isRead);
        for (const n of unread) {
            showNotification({
                title: "YAI'ly — новое уведомление",
                message: n.message || '',
                id: `notif-${n.id}`,
                onClick: () => {
                    openSidePanel();
                    chrome.runtime.sendMessage({ type: 'openNotifications' }).catch(() => {});
                }
            });
        }
        return;
    }

    if (fresh.length === 0) return;

    for (const n of fresh) {
        known.add(n.id);
        showNotification({
            title: "YAI'ly — новое уведомление",
            message: n.message || '',
            id: `notif-${n.id}`,
            onClick: () => {
                openSidePanel();
                chrome.runtime.sendMessage({ type: 'openNotifications' }).catch(() => {});
            }
        });
    }

    await saveKnownIds(known);
}

// ---- запуск / остановка через chrome.alarms ----
function startPolling() {
    chrome.alarms.create(POLL_ALARM, {
        periodInMinutes: 1,
        delayInMinutes: 0.1      // первый запуск ~через 6 сек
    });
    // и сразу один раз, не ждать alarm
    pollNotifications({ fromPanel: false }).catch(() => {});
}

function stopPolling() {
    chrome.alarms.clear(POLL_ALARM);
}

chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === POLL_ALARM) pollNotifications({ fromPanel: false }).catch(() => {});
});

chrome.runtime.onStartup.addListener(startPolling);
chrome.runtime.onInstalled.addListener(startPolling);