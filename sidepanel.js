const authView = document.getElementById('authView');
const mainView = document.getElementById('mainView');
const registerFields = document.getElementById('registerFields');
const authMessage = document.getElementById('authMessage');

const loginInput = document.getElementById('login');
const passwordInput = document.getElementById('password');
const emailInput = document.getElementById('email');
const nameInput = document.getElementById('name');
const surnameInput = document.getElementById('surname');
const ageInput = document.getElementById('age');

const loginBtn = document.getElementById('loginBtn');
const authTabs = Array.from(document.querySelectorAll('#authTabs button'));
const authTabsEl = document.getElementById('authTabs');
const heroBox = document.getElementById('heroBox');
const heroTitle = document.getElementById('heroTitle');
const heroText = document.getElementById('heroText');
const headerSettingsBtn = document.getElementById('headerSettingsBtn');
const headerLogoutBtn = document.getElementById('headerLogoutBtn');
const headerNotifBtn = document.getElementById('headerNotifBtn');
const notifBadge = document.getElementById('notifBadge');
const notifView = document.getElementById('notifView');
const notifBackBtn = document.getElementById('notifBackBtn');
const notifList = document.getElementById('notifList');
const notifEmptyHint = document.getElementById('notifEmptyHint');
const notifClearAllBtn = document.getElementById('notifClearAllBtn');
const doneCount = document.getElementById('doneCount');
const accAvatar = document.getElementById('accAvatar');
const logoutBtn = document.getElementById('logoutBtn');
const btn = document.getElementById('autoTestBtn');
const results = document.getElementById('results');

// Карточка аккаунта
const accName = document.getElementById('accName');
const adminBadge = document.getElementById('adminBadge');
const tokensText = document.getElementById('tokensText');
const tokensFill = document.getElementById('tokensFill');
const tasksText = document.getElementById('tasksText');
const adminBtn = document.getElementById('adminBtn');
const testerLimitsBtn = document.getElementById('testerLimitsBtn');

const confirmView = document.getElementById('confirmView');
const confirmEmailText = document.getElementById('confirmEmailText');
const codeInputs = Array.from(document.querySelectorAll('#codeInputs input'));
const confirmBtn = document.getElementById('confirmBtn');
const confirmBackBtn = document.getElementById('confirmBackBtn');
const resendBtn = document.getElementById('resendBtn');
const resendHint = document.getElementById('resendHint');
const confirmMessage = document.getElementById('confirmMessage');

const settingsView = document.getElementById('settingsView');
const settingsBtn = headerSettingsBtn;
const settingsBackBtn = document.getElementById('settingsBackBtn');

const setName = document.getElementById('setName');
const setSurname = document.getElementById('setSurname');
const setAge = document.getElementById('setAge');
const saveProfileBtn = document.getElementById('saveProfileBtn');
const profileMessage = document.getElementById('profileMessage');

const curPass = document.getElementById('curPass');
const newPass = document.getElementById('newPass');
const newPass2 = document.getElementById('newPass2');
const sendPassCodeBtn = document.getElementById('sendPassCodeBtn');
const passCodeBlock = document.getElementById('passCodeBlock');
const passCode = document.getElementById('passCode');
const confirmPassBtn = document.getElementById('confirmPassBtn');
const passwordMessage = document.getElementById('passwordMessage');

const exportBtn = document.getElementById('exportBtn');

let currentMe = null; // последние данные аккаунта (для подстановки в настройки)

let pendingUserId = null;
let resendTimer = null;

let registerMode = false;
let statusLine = null;
let done = 0;
let total = 0;

const VERIFY_PROMPT = `Ниже приведён тест с вопросами, вариантами ответов и моими ответами.
Пожалуйста, проверь каждый вопрос:
1. Дай правильный ответ с кратким обоснованием (1-2 предложения).
2. Отметь, верный ли мой ответ: ✅ верно / ❌ неверно / ⚠️ частично.
3. Если неверный — объясни, в чём ошибка.
4. В конце выведи сводку: сколько верных, сколько нет.

Отвечай структурированно, номер вопроса сохраняй.`;

function cleanContext(s) {
    return (s || '')
        .replace(/\[\[_____\]\]/g, '___')
        .replace(/_____+/g, '___')
        .replace(/\s+/g, ' ')
        .trim();
}

// "1.2" < "1.10" (не как строки)
function compareLabels(a, b) {
    const pa = String(a).split('.').map(n => Number(n) || 0);
    const pb = String(b).split('.').map(n => Number(n) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const x = pa[i] ?? 0, y = pb[i] ?? 0;
        if (x !== y) return x - y;
    }
    return 0;
}

// ========== ОБЩЕЕ ==========
function send(message) {
    return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage(message, (resp) => {
            if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
            } else {
                resolve(resp);
            }
        });
    });
}

function isTokenExpired(token) {
    try {
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        return payload.exp * 1000 < Date.now();
    } catch {
        return true;
    }
}

// ========== ЭКРАНЫ ==========
function setAuthMessage(text, type) {
    authMessage.textContent = text || '';
    authMessage.className = 'auth-message' + (type ? ` ${type}` : '');
}

function showAuth(message, type) {
    mainView.classList.add('hidden');
    settingsView.classList.add('hidden');
    authView.classList.remove('hidden');
    setAuthMessage(message, type);
}

function setConfirmMessage(text, type) {
    confirmMessage.textContent = text || '';
    confirmMessage.className = 'auth-message' + (type ? ` ${type}` : '');
}

function showConfirm(userId, email) {
    pendingUserId = userId;
    confirmEmailText.textContent = email || '';
    authView.classList.add('hidden');
    mainView.classList.add('hidden');
    confirmView.classList.remove('hidden');
    setConfirmMessage('');
    codeInputs.forEach(i => i.value = '');
    codeInputs[0].focus();
    startResendCooldown(60);
}

function getCode() {
    return codeInputs.map(i => i.value).join('');
}

function startResendCooldown(seconds) {
    clearInterval(resendTimer);
    let left = seconds;
    resendBtn.disabled = true;
    resendHint.textContent = `Повторно можно отправить через ${left} сек`;

    resendTimer = setInterval(() => {
        left--;
        if (left <= 0) {
            clearInterval(resendTimer);
            resendBtn.disabled = false;
            resendHint.textContent = 'Не пришёл код?';
            return;
        }
        resendHint.textContent = `Повторно можно отправить через ${left} сек`;
    }, 1000);
}

codeInputs.forEach((input, i) => {
    input.addEventListener('input', () => {
        input.value = input.value.replace(/\D/g, '').slice(0, 1);
        if (input.value && i < codeInputs.length - 1) codeInputs[i + 1].focus();
    });

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !input.value && i > 0) codeInputs[i - 1].focus();
    });

    input.addEventListener('paste', (e) => {
        const text = (e.clipboardData.getData('text') || '').replace(/\D/g, '');
        if (!text) return;
        e.preventDefault();
        codeInputs.forEach((el, idx) => el.value = text[idx] || '');
        codeInputs[Math.min(text.length, codeInputs.length) - 1]?.focus();
    });
});

confirmBtn.addEventListener('click', async () => {
    const code = getCode();
    if (code.length !== 6) {
        setConfirmMessage('Введи все 6 цифр', 'error');
        return;
    }

    confirmBtn.disabled = true;
    setConfirmMessage('Проверяем код...');

    try {
        const resp = await send({ type: 'confirmEmail', userId: pendingUserId, code });
        if (resp.success) {
            confirmView.classList.add('hidden');
            showAuth(resp.message, 'success');
            setMode(false);
        } else {
            setConfirmMessage(resp.message, 'error');
        }
    } catch (err) {
        setConfirmMessage(`Ошибка: ${err.message}`, 'error');
    } finally {
        confirmBtn.disabled = false;
    }
});

resendBtn.addEventListener('click', async () => {
    resendBtn.disabled = true;
    try {
        const resp = await send({ type: 'resendCode', userId: pendingUserId });
        setConfirmMessage(resp.message, resp.success ? 'success' : 'error');
        if (resp.success) startResendCooldown(60);
        else resendBtn.disabled = false;
    } catch (err) {
        setConfirmMessage(`Ошибка: ${err.message}`, 'error');
        resendBtn.disabled = false;
    }
});

confirmBackBtn.addEventListener('click', () => {
    clearInterval(resendTimer);
    confirmView.classList.add('hidden');
    showAuth('');
    setMode(false);
});

function showMain() {
    authView.classList.add('hidden');
    settingsView.classList.add('hidden');
    mainView.classList.remove('hidden');
    setAuthMessage('');
    loadMe(); // подгружаем имя, роль и остаток токенов
}

function setMode(isRegister) {
    const changed = registerMode !== isRegister;
    registerMode = isRegister;
    registerFields.classList.toggle('collapsed', !isRegister);
    authTabsEl.dataset.mode = isRegister ? 'register' : 'login';
    authTabs.forEach(t => t.classList.toggle('on', (t.dataset.mode === 'register') === isRegister));
    loginBtn.textContent = isRegister ? 'Создать аккаунт' : 'Войти';
    heroTitle.textContent = isRegister ? 'Создай аккаунт' : 'Добро пожаловать';
    heroText.textContent = isRegister
        ? 'Заполни данные, мы отправим код на почту'
        : 'Войди, чтобы решать тесты с помощью AI';
    setAuthMessage('');

    if (changed) {
        heroBox.classList.remove('from-left', 'from-right');
        void heroBox.offsetWidth; // перезапуск анимации
        heroBox.classList.add(isRegister ? 'from-right' : 'from-left');
    }
}

authTabs.forEach(t => t.addEventListener('click', () => setMode(t.dataset.mode === 'register')));

new MutationObserver(() => {
    const onMain = !mainView.classList.contains('hidden');
    headerSettingsBtn.classList.toggle('hidden', !onMain);
    headerLogoutBtn.classList.toggle('hidden', !onMain);
    headerNotifBtn.classList.toggle('hidden', !onMain);
}).observe(mainView, { attributes: true, attributeFilter: ['class'] });

// ========== КАРТОЧКА АККАУНТА ==========
function formatNumber(n) {
    return Number(n).toLocaleString('ru-RU');
}

function renderMe(me) {
    currentMe = me;
    accName.textContent = me.name || me.login;
    accAvatar.textContent = (me.name || me.login || '?').trim().charAt(0).toUpperCase();

    const role = me.role;
    const isAdmin = role === 'Admin';
    const isTester = role === 'Tester';
    const showBadge = isAdmin || isTester;

    adminBadge.textContent = isAdmin ? 'ADMIN' : isTester ? 'TESTER' : '';
    adminBadge.classList.toggle('hidden', !showBadge);
    adminBadge.classList.toggle('admin', isAdmin);
    adminBadge.classList.toggle('tester', isTester);

    adminBtn.classList.toggle('hidden', !isAdmin);
    testerLimitsBtn.classList.toggle('hidden', !isTester);

    renderTasks(me);

    if (me.tokenLimits == null) {
        tokensText.textContent = 'Без лимита';
        tokensFill.style.width = '100%';
        tokensFill.className = 'bar-fill';
        return;
    }

    const left = Math.max(0, me.tokenLeft ?? me.tokenLimits);
    const percent = me.tokenLimits > 0 ? Math.round((left / me.tokenLimits) * 100) : 0;

    tokensText.textContent = `${formatNumber(left)} / ${formatNumber(me.tokenLimits)}`;
    tokensFill.style.width = Math.min(100, percent) + '%';
    tokensFill.className = 'bar-fill' + (percent <= 10 ? ' danger' : percent <= 30 ? ' warn' : '');
}

function renderTasks(me) {
    if (!tasksText) return;

    const left = me.tasksLimitLeft;

    if (left == null) {
        tasksText.textContent = 'Без лимита';
        tasksText.className = '';
        return;
    }

    const n = Math.max(0, Number(left));
    tasksText.textContent = formatNumber(n);
    tasksText.className = n <= 0 ? 'danger' : n <= 2 ? 'warn' : '';
}

async function loadMe() {
    try {
        const resp = await send({ type: 'getMe' });

        // Токен истёк или аккаунт заблокирован - возвращаем на экран входа
        if (resp.authRequired) {
            showAuth(resp.message, 'error');
            return;
        }
        if (resp.success) renderMe(resp.me);
        if (resp.success) {
            renderMe(resp.me);
            loadNotifBadge();
        }
    } catch (err) {
        console.warn('Не удалось загрузить данные аккаунта:', err.message);
    }
}

adminBtn.addEventListener('click', () => send({ type: 'openAdmin' }));

testerLimitsBtn.addEventListener('click', async () => {
    if (!currentMe || currentMe.role !== 'Tester') return;
    if (!confirm('Отправить администратору запрос на расширение лимитов?')) return;

    testerLimitsBtn.disabled = true;
    const originalText = testerLimitsBtn.textContent;
    testerLimitsBtn.textContent = 'Отправляем...';

    try {
        const resp = await send({ type: 'requestLimitsExpansion' });
        if (checkAuth(resp)) return;

        if (resp.success) {
            testerLimitsBtn.textContent = '✅ Запрос отправлен администратору';
        } else {
            testerLimitsBtn.textContent = `❌ ${resp.message || 'Не удалось отправить'}`;
        }
    } catch (err) {
        testerLimitsBtn.textContent = `❌ ${err.message}`;
    } finally {
        setTimeout(() => {
            testerLimitsBtn.textContent = originalText;
            testerLimitsBtn.disabled = false;
        }, 3000);
    }
});


// ========== ВХОД / РЕГИСТРАЦИЯ ==========
async function doLogin() {
    const login = loginInput.value.trim();
    const password = passwordInput.value;

    if (!login || !password) {
        setAuthMessage('Заполни логин и пароль', 'error');
        return;
    }

    loginBtn.disabled = true;
    setAuthMessage('Входим...');

    try {
        const resp = await send({ type: 'login', login, password });
        if (resp.success) {
            passwordInput.value = '';
            showMain();
        } else {
            setAuthMessage(resp.message, 'error');
        }
    } catch (err) {
        setAuthMessage(`Ошибка: ${err.message}`, 'error');
    } finally {
        loginBtn.disabled = false;
    }
}

async function doRegister() {
    const login = loginInput.value.trim();
    const password = passwordInput.value;
    const email = emailInput.value.trim();
    const name = nameInput.value.trim();
    const surname = surnameInput.value.trim();
    const age = ageInput.value;

    if (!login || !password || !email || !name || !age) {
        setAuthMessage('Заполни логин, пароль, email, имя и возраст', 'error');
        return;
    }

    loginBtn.disabled = true;
    setAuthMessage('Регистрируем...');

    try {
        const resp = await send({ type: 'register', login, password, email, name, surname, age });
        if (resp.success) {
            showConfirm(resp.userId, email);
        } else {
            setAuthMessage(resp.message, 'error');
        }
    } catch (err) {
        setAuthMessage(`Ошибка: ${err.message}`, 'error');
    } finally {
        loginBtn.disabled = false;
    }
}

loginBtn.addEventListener('click', () => {
    if (registerMode) doRegister();
    else doLogin();
});

async function doLogout() {
    await send({ type: 'logout' }).catch(() => {});
    results.innerHTML = '';
    doneCount.textContent = '';
    showAuth('Ты вышел из аккаунта');
}

logoutBtn.addEventListener('click', doLogout);
headerLogoutBtn.addEventListener('click', doLogout);

// ========== НАСТРОЙКИ ==========
function setMsg(el, text, type) {
    el.textContent = text || '';
    el.className = 'auth-message' + (type ? ` ${type}` : '');
}

// Если сессия истекла, отправляем на экран входа
function checkAuth(resp) {
    if (resp.authRequired) {
        showAuth(resp.message, 'error');
        return true;
    }
    return false;
}

function showSettings() {
    mainView.classList.add('hidden');
    settingsView.classList.remove('hidden');

    setName.value = currentMe?.name || '';
    setSurname.value = currentMe?.surname || '';
    setAge.value = currentMe?.age ?? '';

    curPass.value = '';
    newPass.value = '';
    newPass2.value = '';
    passCode.value = '';
    passCodeBlock.classList.add('hidden');
    setMsg(profileMessage, '');
    setMsg(passwordMessage, '');
}

settingsBtn.addEventListener('click', showSettings);

settingsBackBtn.addEventListener('click', () => {
    settingsView.classList.add('hidden');
    mainView.classList.add('from-left');
    mainView.addEventListener('animationend', () => mainView.classList.remove('from-left'), { once: true });
    mainView.classList.remove('hidden');
});

// --- Профиль ---
saveProfileBtn.addEventListener('click', async () => {
    const name = setName.value.trim();
    const surname = setSurname.value.trim();
    const age = setAge.value ? Number(setAge.value) : null;

    if (!name) {
        setMsg(profileMessage, 'Имя не может быть пустым', 'error');
        return;
    }

    saveProfileBtn.disabled = true;
    setMsg(profileMessage, 'Сохраняем...');

    try {
        const resp = await send({ type: 'updateProfile', name, surname, age });
        if (checkAuth(resp)) return;

        setMsg(profileMessage, resp.message, resp.success ? 'success' : 'error');
        if (resp.success) loadMe(); // обновим имя в карточке аккаунта
    } catch (err) {
        setMsg(profileMessage, `Ошибка: ${err.message}`, 'error');
    } finally {
        saveProfileBtn.disabled = false;
    }
});

// --- Смена пароля: отправить код ---
sendPassCodeBtn.addEventListener('click', async () => {
    if (!curPass.value || !newPass.value) {
        setMsg(passwordMessage, 'Заполни текущий и новый пароль', 'error');
        return;
    }
    if (newPass.value !== newPass2.value) {
        setMsg(passwordMessage, 'Новые пароли не совпадают', 'error');
        return;
    }

    sendPassCodeBtn.disabled = true;
    setMsg(passwordMessage, 'Отправляем код...');

    try {
        const resp = await send({
            type: 'requestPasswordChange',
            currentPassword: curPass.value,
            newPassword: newPass.value
        });
        if (checkAuth(resp)) return;

        setMsg(passwordMessage, resp.message, resp.success ? 'success' : 'error');
        if (resp.success) {
            passCodeBlock.classList.remove('hidden');
            passCode.focus();
        }
    } catch (err) {
        setMsg(passwordMessage, `Ошибка: ${err.message}`, 'error');
    } finally {
        sendPassCodeBtn.disabled = false;
    }
});

// --- Смена пароля: подтвердить кодом ---
confirmPassBtn.addEventListener('click', async () => {
    const code = passCode.value.trim();
    if (code.length !== 6) {
        setMsg(passwordMessage, 'Введи 6 цифр из письма', 'error');
        return;
    }

    confirmPassBtn.disabled = true;
    setMsg(passwordMessage, 'Проверяем код...');

    try {
        const resp = await send({ type: 'confirmPasswordChange', code });
        if (checkAuth(resp)) return;

        setMsg(passwordMessage, resp.message, resp.success ? 'success' : 'error');
        if (resp.success) {
            curPass.value = '';
            newPass.value = '';
            newPass2.value = '';
            passCode.value = '';
            passCodeBlock.classList.add('hidden');
        }
    } catch (err) {
        setMsg(passwordMessage, `Ошибка: ${err.message}`, 'error');
    } finally {
        confirmPassBtn.disabled = false;
    }
});

// ========== УВЕДОМЛЕНИЯ ==========
function formatNotifDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function updateNotifBadge(count) {
    if (count > 0) {
        notifBadge.textContent = count > 99 ? '99+' : String(count);
        notifBadge.classList.remove('hidden');
    } else {
        notifBadge.classList.add('hidden');
        notifBadge.textContent = '';
    }
}

async function loadNotifBadge() {
    try {
        const resp = await send({ type: 'getNotifications' });
        if (!resp.success || !Array.isArray(resp.data)) return;
        const unread = resp.data.filter(n => !n.isRead).length;
        updateNotifBadge(unread);
    } catch (err) {
        console.warn('Не удалось загрузить уведомления:', err.message);
    }
}

function renderNotifications(list) {
    notifList.innerHTML = '';
    notifEmptyHint.textContent = 'Пока нет уведомлений';
    notifEmptyHint.classList.toggle('hidden', list.length > 0);
    notifClearAllBtn.classList.toggle('hidden', list.length === 0);

    list.forEach(n => {
        const item = document.createElement('div');
        item.className = 'notif-item' + (n.isRead ? '' : ' unread');

        const top = document.createElement('div');
        top.className = 'notif-top';

        const date = document.createElement('span');
        date.className = 'notif-date';
        date.textContent = formatNotifDate(n.date);
        top.appendChild(date);

        const del = document.createElement('button');
        del.className = 'notif-del';
        del.textContent = '✕';
        del.title = 'Удалить';
        del.addEventListener('click', async (e) => {
            e.stopPropagation(); // чтобы клик по кресту не отмечал уведомление прочитанным
            const resp = await send({ type: 'archiveNotification', id: n.id });
            if (checkAuth(resp)) return;
            if (resp.success) {
                item.remove();
                if (!notifList.children.length) {
                    notifEmptyHint.classList.remove('hidden');
                    notifClearAllBtn.classList.add('hidden');
                }
                if (!n.isRead) loadNotifBadge();
            }
        });
        top.appendChild(del);

        const text = document.createElement('div');
        text.className = 'notif-text';
        text.textContent = n.message;

        item.appendChild(top);
        item.appendChild(text);

        if (!n.isRead) {
            item.addEventListener('click', async () => {
                const resp = await send({ type: 'markNotificationRead', id: n.id });
                if (checkAuth(resp)) return;
                if (resp.success) {
                    item.classList.remove('unread');
                    loadNotifBadge();
                }
            }, { once: true });
        }

        notifList.appendChild(item);
    });
}

async function showNotifications() {
    mainView.classList.add('hidden');
    notifView.classList.remove('hidden');
    notifList.innerHTML = '';
    notifEmptyHint.textContent = 'Загружаем...';
    notifEmptyHint.classList.remove('hidden');
    notifClearAllBtn.classList.add('hidden');

    try {
        const resp = await send({ type: 'getNotifications' });
        if (checkAuth(resp)) return;

        if (resp.success && Array.isArray(resp.data)) {
            const sorted = [...resp.data].sort((a, b) => new Date(b.date) - new Date(a.date));
            renderNotifications(sorted);
        } else {
            notifEmptyHint.textContent = resp.message || 'Не удалось загрузить уведомления';
        }
    } catch (err) {
        notifEmptyHint.textContent = `Ошибка: ${err.message}`;
    }
}

headerNotifBtn.addEventListener('click', showNotifications);

notifBackBtn.addEventListener('click', () => {
    notifView.classList.add('hidden');
    mainView.classList.add('from-left');
    mainView.addEventListener('animationend', () => mainView.classList.remove('from-left'), { once: true });
    mainView.classList.remove('hidden');
});

notifClearAllBtn.addEventListener('click', async () => {
    notifClearAllBtn.disabled = true;
    try {
        const resp = await send({ type: 'archiveAllNotifications' });
        if (checkAuth(resp)) return;
        if (resp.success) {
            notifList.innerHTML = '';
            notifEmptyHint.textContent = 'Пока нет уведомлений';
            notifEmptyHint.classList.remove('hidden');
            notifClearAllBtn.classList.add('hidden');
            updateNotifBadge(0);
        }
    } catch (err) {
        console.warn('Не удалось архивировать уведомления:', err.message);
    } finally {
        notifClearAllBtn.disabled = false;
    }
});

// ========== РЕЗУЛЬТАТЫ ТЕСТА ==========
function addText(text, className) {
    const p = document.createElement('p');
    p.textContent = text;
    if (className) p.className = className;
    results.appendChild(p);
    return p;
}

function addResult(d) {
    const details = document.createElement('details');
    details.className = 'result' + (d.status === '✅' ? '' : ' fail');

    const summary = document.createElement('summary');
    summary.textContent = `${d.status} Вопрос ${d.question}`;
    details.appendChild(summary);

    const body = document.createElement('div');
    body.className = 'body';
    body.textContent = d.answer;
    details.appendChild(body);

    results.appendChild(details);
    details.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function updateDoneCount() {
    doneCount.textContent = total ? `${done} из ${total}` : '';
}

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type !== 'progress') return;

    if (msg.kind === 'start') {
        total = msg.total;
        done = 0;
        if (statusLine) statusLine.textContent = `Решаю тест: 0 из ${total}...`;
        updateDoneCount();
    }

    if (msg.kind === 'result') {
        done++;
        addResult(msg);
        if (statusLine) statusLine.textContent = `Решаю тест: ${done} из ${total}...`;
        updateDoneCount();
    }
});

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'openNotifications') {
        if (!mainView.classList.contains('hidden') || !notifView.classList.contains('hidden')) {
            showNotifications();
        }
    }
});

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'exportReady' && msg.count > 0) {
        exportBtn.classList.remove('hidden');
        exportBtn.textContent = `📥 Скачать результаты (${msg.count})`;
    }
});

async function autoSolveTest() {
    btn.disabled = true;
    results.innerHTML = '';
    total = 0;
    doneCount.textContent = '';
    statusLine = document.createElement('div');
    statusLine.className = 'status-line';
    statusLine.textContent = 'Ищу вопросы на странице...';
    results.appendChild(statusLine);

    try {
        const response = await send({ type: 'autoAnswer' });

        // Токен истёк или аккаунт заблокирован - возвращаем на экран входа
        if (response.authRequired) {
            showAuth(response.message, 'error');
            return;
        }

        statusLine.textContent = response.success
            ? `✅ ${response.message}`
            : `❌ ${response.message}`;
        statusLine.className = 'status-line ' + (response.success ? 'success' : 'error');

        if (total > 0) {
            addText('📌 Внимательно проверь ответы! AI может ошибаться.', 'warning');
        }

        loadMe(); // обновляем остаток токенов после теста
    } catch (error) {
        statusLine.textContent = `❌ Ошибка: ${error.message}`;
        statusLine.className = 'status-line error';
    } finally {
        btn.disabled = false;
    }
}

btn.addEventListener('click', autoSolveTest);

// ========== СТАРТ ==========
chrome.storage.local.get(['token', 'login', 'email', 'pendingUserId', 'pendingEmail']).then(
    ({ token, login, email, pendingUserId, pendingEmail }) => {
        if (login) loginInput.value = login;
        if (email) emailInput.value = email;

        if (token && !isTokenExpired(token)) {
            showMain();
        } else if (pendingUserId) {
            showConfirm(pendingUserId, pendingEmail);
        } else {
            showAuth(token ? 'Сессия истекла, войди заново' : '', token ? 'error' : undefined);
        }
    }
);


// ========== ЭКСПОРТ РЕЗУЛЬТАТОВ ==========

function buildExportText(data) {
    const lines = [];
    const d = new Date(data.date);
    const dateStr = isNaN(d) ? '—' : d.toLocaleString('ru-RU');

    lines.push('════════════════════════════════════════');
    lines.push("  РЕЗУЛЬТАТЫ ТЕСТА — YAI'ly");
    lines.push('════════════════════════════════════════');
    lines.push(`Дата: ${dateStr}`);
    lines.push(`URL: ${data.url || '—'}`);
    lines.push(`Всего ответов: ${data.items.length}`);
    lines.push('');

    const byPage = new Map();
    for (const it of data.items) {
        if (!byPage.has(it.page)) byPage.set(it.page, []);
        byPage.get(it.page).push(it);
    }

    for (const [page, items] of byPage) {
        lines.push(`───────── Страница ${page} ─────────`);
        lines.push('');

        const byCondition = new Map();
        for (const it of items) {
            const key = it.condition || `__q${it.questionNum}`;
            if (!byCondition.has(key)) byCondition.set(key, []);
            byCondition.get(key).push(it);
        }

        for (const [condition, subs] of byCondition) {
            if (condition && !condition.startsWith('__')) {
                lines.push('Условие:');
                lines.push(condition);
                lines.push('');
            }

            const sortedSubs = [...subs].sort((a, b) => compareLabels(a.label, b.label));

            const opts = sortedSubs[0].options || [];
            const optImgs = sortedSubs[0].optionImages || [];
            if (opts.length) {
                parts.push('<h3>Варианты ответов</h3><ol type="A">');
                opts.forEach((o, i) => {
                    const img = optImgs[i];
                    if (img) {
                        parts.push(`<li><img src="${img}" alt="option ${String.fromCharCode(65+i)}"></li>`);
                    } else {
                        parts.push(`<li>${escapeHtml(o)}</li>`);
                    }
                });
                parts.push('</ol>');
            }

            for (const it of sortedSubs) {
                const num = it.label || it.questionNum;
                const itOptImgs = it.optionImages || [];

                let chosenHtml;
                if (it.chosen && it.options?.length) {
                    const idx = it.options.findIndex(o => o === it.chosen);
                    if (idx >= 0 && itOptImgs[idx]) {
                        chosenHtml = `<img src="${itOptImgs[idx]}" alt="chosen" style="max-height:100px;vertical-align:middle"> (вариант ${String.fromCharCode(65 + idx)})`;
                    } else if (idx >= 0) {
                        chosenHtml = `${String.fromCharCode(65 + idx)}) ${escapeHtml(it.chosen)}`;
                    } else {
                        chosenHtml = escapeHtml(it.chosen);
                    }
                } else {
                    chosenHtml = escapeHtml(it.chosen || '—');
                }

                const ctx = cleanContext(it.subContext);
                parts.push(`<div class="q${it.ok ? '' : ' fail'}">`);
                parts.push(`<b>Вопрос ${escapeHtml(num)}</b>`);
                if (ctx) parts.push(`<p><em>Задание:</em> ${escapeHtml(ctx)}</p>`);
                parts.push(`<p><em>Мой ответ:</em> ${chosenHtml}</p>`);
                parts.push(`<p><em>Статус:</em> ${it.ok ? '✅' : '❌'}</p>`);
                parts.push('</div>');
            }
        }
        lines.push('');
    }

    lines.push('════════════════════════════════════════');
    lines.push('  ПРОМПТ ДЛЯ ПРОВЕРКИ');
    lines.push('════════════════════════════════════════');
    lines.push('');
    lines.push(VERIFY_PROMPT);
    lines.push('');

    return lines.join('\n');
}

function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function buildExportHtml(data) {
    const parts = [];
    parts.push('<!DOCTYPE html><html><head><meta charset="utf-8">');
    parts.push('<title>YAI\'ly — результаты</title>');
    parts.push('<style>');
    parts.push('body{font-family:system-ui,-apple-system,sans-serif;max-width:900px;margin:2em auto;padding:0 1em;line-height:1.55;color:#222}');
    parts.push('h1{font-size:1.4em;border-bottom:2px solid #10a37f;padding-bottom:.3em}');
    parts.push('h2{font-size:1.15em;margin-top:1.5em;color:#555}');
    parts.push('h3{font-size:1em;margin-top:1.2em}');
    parts.push('img{max-width:100%;height:auto;border:1px solid #ddd;border-radius:4px;margin:.6em 0;display:block}');
    parts.push('.q{margin:1em 0;padding:.8em 1em;border-left:3px solid #10a37f;background:#f9f9f9;border-radius:4px}');
    parts.push('.q.fail{border-left-color:#ff6b6b;background:#fff5f5}');
    parts.push('.q b{display:block;margin-bottom:.3em}');
    parts.push('.q p{margin:.25em 0}');
    parts.push('ol[type=A]{padding-left:1.5em}');
    parts.push('pre{background:#f4f4f4;padding:1em;border-radius:6px;white-space:pre-wrap;word-wrap:break-word;font-family:ui-monospace,Consolas,monospace;font-size:.9em}');
    parts.push('.meta{color:#666;font-size:.9em;margin-bottom:1.5em}');
    parts.push('</style></head><body>');

    parts.push('<h1>РЕЗУЛЬТАТЫ ТЕСТА — YAI\'ly</h1>');
    parts.push(`<div class="meta">Дата: ${new Date(data.date).toLocaleString('ru-RU')}<br>`);
    parts.push(`URL: ${escapeHtml(data.url || '—')}<br>`);
    parts.push(`Всего ответов: ${data.items.length}</div>`);

    const byPage = new Map();
    for (const it of data.items) {
        if (!byPage.has(it.page)) byPage.set(it.page, []);
        byPage.get(it.page).push(it);
    }

    for (const [page, items] of byPage) {
        parts.push(`<h2>Страница ${page}</h2>`);

        const byCondition = new Map();
        for (const it of items) {
            const key = it.condition || `__q${it.questionNum}`;
            if (!byCondition.has(key)) byCondition.set(key, []);
            byCondition.get(key).push(it);
        }

        for (const [condition, subs] of byCondition) {
            if (condition && !condition.startsWith('__')) {
                parts.push('<h3>Условие</h3>');
                parts.push(`<p>${escapeHtml(condition)}</p>`);
            }

            // картинки из первого item группы (у cloze все sub'ы одного вопроса)
            const imgs = subs[0].images || [];
            for (const img of imgs) {
                parts.push(`<img src="${img}" alt="image">`);
            }

            const sortedSubs = [...subs].sort((a, b) => compareLabels(a.label, b.label));

            const opts = sortedSubs[0].options || [];
            if (opts.length) {
                parts.push('<h3>Варианты ответов</h3><ol type="A">');
                opts.forEach(o => parts.push(`<li>${escapeHtml(o)}</li>`));
                parts.push('</ol>');
            }

            for (const it of sortedSubs) {
                const num = it.label || it.questionNum;
                let chosen = it.chosen || '—';
                if (it.chosen && it.options?.length) {
                    const idx = it.options.findIndex(o => o === it.chosen);
                    if (idx >= 0) chosen = `${String.fromCharCode(65 + idx)}) ${it.chosen}`;
                }
                const ctx = cleanContext(it.subContext);

                parts.push(`<div class="q${it.ok ? '' : ' fail'}">`);
                parts.push(`<b>Вопрос ${escapeHtml(num)}</b>`);
                if (ctx) parts.push(`<p><em>Задание:</em> ${escapeHtml(ctx)}</p>`);
                parts.push(`<p><em>Мой ответ:</em> ${escapeHtml(chosen)}</p>`);
                parts.push(`<p><em>Статус:</em> ${it.ok ? '✅' : '❌'}</p>`);
                parts.push('</div>');
            }
        }
    }

    parts.push('<hr><h2>Промпт для проверки</h2>');
    parts.push(`<pre>${escapeHtml(VERIFY_PROMPT)}</pre>`);
    parts.push('</body></html>');

    return parts.join('\n');
}



exportBtn.addEventListener('click', async () => {
    const { lastExport } = await chrome.storage.local.get('lastExport');
    if (!lastExport || !lastExport.items?.length) {
        exportBtn.textContent = '❌ Нет данных';
        setTimeout(() => { exportBtn.textContent = '📥 Скачать результаты'; }, 1500);
        return;
    }

    const hasImages = lastExport.items.some(it => (it.images || []).length > 0);
    const useHtml = hasImages
        ? confirm('Есть картинки. Скачать HTML (картинки встроены)?\n\nOK = HTML, Отмена = TXT')
        : false;

    const text = useHtml ? buildExportHtml(lastExport) : buildExportText(lastExport);
    const ext = useHtml ? 'html' : 'txt';
    const mime = useHtml ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8';

    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);

    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `yai-ly-${stamp}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    exportBtn.textContent = '✅ Скачано';
    setTimeout(() => {
        exportBtn.textContent = `📥 Скачать результаты (${lastExport.items.length})`;
    }, 1500);
});

chrome.runtime.sendMessage({ type: 'pollNow' }).catch(() => {});