// yuketang.js — 雨课堂控制台前端，按阶段刷新服务端状态。
'use strict';

const $ = (id) => document.getElementById(id);

// 运行参数始终可恢复；认证字段仅在用户显式勾选“记住登录凭据”后持久化。
const RUN_KEYS = ['platform_host', 'video_speed', 'heartbeat_interval', 'max_workers', 'skip_completed',
    'test_mode', 'test_video_count', 'use_concurrent', 'auto_richtext',
    'richtext_stay_seconds', 'richtext_skip_delay', 'debug'];
const AUTH_KEYS = ['classroom_id', 'sign', 'university_id', 'csrf_token', 'session_id'];
const STORE_KEY = 'yk_run_params';
const AUTH_STORE_KEY = 'yk_auth_params';
const REMEMBER_AUTH_KEY = 'yk_remember_auth';
const BOOL_RUN = new Set(['skip_completed', 'test_mode', 'use_concurrent', 'auto_richtext', 'debug']);

// 两个平台都填写同一组字段，但课程 URL、Cookie 所在域名及 sign 的取得方式不同。
// 内容仅作本机界面提示，不会把任何值写入日志或 localStorage。
const PLATFORM_GUIDES = {
    'changjiang.yuketang.cn': {
        label: '长江雨课堂',
        course: '课程目录页 URL 中提取：<br><code class="g-code">/pro/livecast/&lt;课堂 ID&gt;?sign=&lt;SIGN&gt;</code>。不要把视频 ID 或 course_id 填到课堂 ID。',
        cookie: 'F12 → Application → Cookies → <code class="g-code">https://changjiang.yuketang.cn</code><br><code class="g-code">csrftoken / sessionid / uv_id（或 university_id）</code>',
        tip: '学校 ID 优先填 uv_id。每项只复制“值”，不要复制整段 Cookie，也不要截图或发送凭据。',
    },
    'njauyjs.yuketang.cn': {
        label: '南京农业大学雨课堂',
        course: '登录后进入课程目录页，从地址中提取 <code class="g-code">classroom_id</code> 与 <code class="g-code">sign</code>。地址未显示 sign 时，在 F12 → Network 刷新目录，查看 chapter 请求的 Query String。',
        cookie: 'F12 → Application → Cookies → <code class="g-code">https://njauyjs.yuketang.cn</code><br><code class="g-code">csrftoken / sessionid / uv_id（或 university_id）</code>',
        tip: '平台的 xtbz=cloud 已自动处理，无需填写。课堂 ID 不是视频 ID 或 course_id；每项只复制本机的“值”。',
    },
};

let pollTimer = null;
let failCount = 0;
let stopRequested = false;   // 前端本地标记：STOP 已受理，等待 state=stopped
let courseConsoleActive = false;
let courseConsoleInitialized = false;
let timelineTasks = [];
let timelineRows = [];
let timelineFrame = 0;
let lastTimelineFocusKey = '';
let lastRenderedState = null;
let lastSnapshot = null;
let pendingCommand = null;
let statusRequestId = 0;
let activeYukeAnimations = [];

// ---------------- API ----------------

async function api(path, payload) {
    const opt = payload !== undefined
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
        : {};
    const resp = await fetch(path, opt);
    const data = await resp.json().catch(() => ({ ok: false, error: '响应解析失败' }));
    return { status: resp.status, data };
}

// ---------------- 参数读写 ----------------

function collectParams() {
    const p = {};
    for (const k of AUTH_KEYS) p[k] = $('f_' + k).value.trim();
    for (const k of RUN_KEYS) {
        p[k] = BOOL_RUN.has(k) ? $('f_' + k).checked : $('f_' + k).value.trim();
    }
    return p;
}

function saveRunParams() {
    try {
        const params = collectParams();
        const only = {};
        for (const k of RUN_KEYS) only[k] = params[k];
        localStorage.setItem(STORE_KEY, JSON.stringify(only));
        const remember = !!($('f_remember_auth') && $('f_remember_auth').checked);
        if (remember) {
            const auth = {};
            for (const k of AUTH_KEYS) auth[k] = params[k];
            localStorage.setItem(AUTH_STORE_KEY, JSON.stringify(auth));
            localStorage.setItem(REMEMBER_AUTH_KEY, 'true');
        } else {
            localStorage.removeItem(AUTH_STORE_KEY);
            localStorage.removeItem(REMEMBER_AUTH_KEY);
        }
        if (typeof window.savePortableState === 'function') window.savePortableState();
    } catch (e) { /* 存储不可用时静默 */ }
}

function loadRunParams() {
    try {
        const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
        for (const k of RUN_KEYS) {
            if (!(k in saved)) continue;
            if (BOOL_RUN.has(k)) $('f_' + k).checked = !!saved[k];
            else $('f_' + k).value = saved[k];
        }
        const remember = localStorage.getItem(REMEMBER_AUTH_KEY) === 'true';
        const rememberBox = $('f_remember_auth');
        if (rememberBox) rememberBox.checked = remember;
        if (remember) {
            const auth = JSON.parse(localStorage.getItem(AUTH_STORE_KEY) || '{}');
            for (const k of AUTH_KEYS) {
                if (typeof auth[k] === 'string') $('f_' + k).value = auth[k];
            }
        }
    } catch (e) { /* 忽略损坏数据 */ }
}

function updatePlatformGuide() {
    const select = $('f_platform_host');
    const host = (select && select.value) || 'changjiang.yuketang.cn';
    const guide = PLATFORM_GUIDES[host];
    if (!guide) return;
    const course = $('guideCourse');
    const cookie = $('guideCookie');
    const tip = $('guideTip');
    if (course) course.innerHTML = guide.course;
    if (cookie) cookie.innerHTML = guide.cookie;
    if (tip) tip.textContent = guide.tip;
    const badge = $('mockBadge');
    if (badge) badge.textContent = guide.label;
}

// ---------------- 动作 ----------------

async function doAnalyze() {
    const button = $('btnAnalyze');
    if (button.disabled) return;
    flashCfg('');
    const params = collectParams();
    saveRunParams();
    button.disabled = true;
    button.textContent = '正在连接…';
    try {
        const { status, data } = await api('/api/yuketang/analyze', params);
        if (status !== 202) throw new Error(data.error || '无法开始分析');
        stopRequested = false;
        await renderNow();
        stopPolling();
        startPolling();
    } catch (error) {
        flashCfg(error.message);
    } finally {
        button.disabled = false;
        button.textContent = '分析课程';
    }
}

function playCourseStart(button) {
    const panel = document.querySelector('.yk-exec');
    if (!button || !panel || yukePrefersReducedMotion()) return;
    const bounds = panel.getBoundingClientRect();
    const from = button.getBoundingClientRect();
    panel.style.setProperty('--run-origin-x', (from.left + from.width / 2 - bounds.left) + 'px');
    panel.style.setProperty('--run-origin-y', (from.top + from.height / 2 - bounds.top) + 'px');
    panel.classList.add('yk-run-activating');
    const finish = event => {
        if (event.animationName !== 'ykMotionPanelReveal') return;
        panel.classList.remove('yk-run-activating');
        panel.removeEventListener('animationend', finish);
        panel.removeEventListener('animationcancel', finish);
    };
    panel.addEventListener('animationend', finish);
    panel.addEventListener('animationcancel', finish);
}

async function runCourseCommand(command) {
    if (pendingCommand || !lastSnapshot) return;
    const state = lastSnapshot.state;
    if (command === 'reset' && state === 'idle') {
        $('f_platform_host').focus();
        return;
    }

    pendingCommand = command;
    flashExec('');
    if (command === 'start') playCourseStart(document.querySelector('.yk-btn-start'));
    renderActions(lastSnapshot);
    try {
        const { status, data } = await api('/api/yuketang/' + command, {});
        if (status !== (command === 'reset' ? 200 : 202)) throw new Error(data.error || '操作未完成');
        if (command === 'stop') stopRequested = Boolean(data.stop_requested);
        if (command === 'reset') {
            stopRequested = false;
            timelineTasks = [];
            timelineRows = [];
            lastTimelineFocusKey = '';
            renderLogs._k = '';
            $('timeline').innerHTML = '';
        }
        await renderNow();
    } catch (error) {
        flashExec(error.message);
        if (command === 'start') document.querySelector('.yk-exec')?.classList.remove('yk-run-activating');
    } finally {
        pendingCommand = null;
        renderActions(lastSnapshot);
    }
}

function doStart() { return runCourseCommand('start'); }
function doStop() { return runCourseCommand('stop'); }
function doReset() { return runCourseCommand('reset'); }

function flashCfg(msg) { $('cfgError').textContent = msg || ''; }

function flashExec(msg) {
    const node = $('execError');
    node.textContent = msg || '';
    node.hidden = !msg;
}

function emptyConsoleState(title, hint) {
    return `<div class="yk-empty-state">
        <span class="yk-empty-state-marker" aria-hidden="true"></span>
        <span class="yk-empty-state-copy">
            <span class="yk-empty-state-title">${esc(title)}</span>
            <small>${esc(hint)}</small>
        </span>
    </div>`;
}

// ---------------- 轮询 ----------------

function startPolling() {
    if (!courseConsoleActive || document.hidden || pollTimer) return;
    poll();
}
function stopPolling() {
    if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
    }
}
function poll() {
    const timeout = setTimeout(async () => {
        await renderNow();
        if (pollTimer === timeout) {
            pollTimer = null;
            startPolling();
        }
    }, lastRenderedState === 'analyzing' ? 250 : 1000);
    pollTimer = timeout;
}

async function renderNow() {
    if (!courseConsoleActive || document.hidden) return;
    const request = ++statusRequestId;
    try {
        const response = await fetch('/api/yuketang/status');
        if (!response.ok) throw new Error('状态读取失败');
        const snap = await response.json();
        if (request !== statusRequestId || !courseConsoleActive || document.hidden) return;
        failCount = 0;
        $('mockBadge').classList.remove('offline');
        render(snap);
    } catch (error) {
        if (request === statusRequestId && courseConsoleActive && !document.hidden && ++failCount >= 3) {
            $('mockBadge').classList.add('offline');
        }
    }
}

// ---------------- 渲染 ----------------

const STATE_LABEL = { idle: '待配置', analyzing: '分析中', ready: '待启动', running: '执行中', finished: '已完成', stopped: '已暂停', error: '执行异常' };

function yukePrefersReducedMotion() {
    return typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function registerYukeAnimation(animation, cleanup) {
    if (!animation) return;
    activeYukeAnimations.push(animation);
    animation.finished.catch(function () {}).finally(function () {
        if (typeof cleanup === 'function') cleanup();
        if (activeYukeAnimations.includes(animation)) {
            try { animation.cancel(); } catch (e) {}
            activeYukeAnimations = activeYukeAnimations.filter(entry => entry !== animation);
        }
    });
}

function captureYukeTerminalOrigin() {
    const panel = document.querySelector('.yk-exec');
    const source = $('runProgressBar');
    if (!panel || !source) return null;
    const panelRect = panel.getBoundingClientRect();
    const sourceRect = source.getBoundingClientRect();
    return {
        x: sourceRect.right - panelRect.left,
        y: sourceRect.top + sourceRect.height / 2 - panelRect.top
    };
}

function animateYukeTerminalTransition(state, origin) {
    const panel = document.querySelector('.yk-exec');
    const icon = $('terminalBanner').querySelector('.terminal-icon');
    if (!panel || !icon || !origin || panel.getClientRects().length === 0 || yukePrefersReducedMotion()) return;

    const bounds = panel.getBoundingClientRect();
    const destination = icon.getBoundingClientRect();
    const dx = destination.left + destination.width / 2 - bounds.left - origin.x;
    const dy = destination.top + destination.height / 2 - bounds.top - origin.y;
    const signal = document.createElement('span');
    signal.className = 'yk-settle-signal';
    signal.style.left = origin.x + 'px';
    signal.style.top = origin.y + 'px';
    signal.style.color = state === 'finished' ? 'var(--success)' : state === 'stopped' ? 'var(--warning)' : 'var(--danger)';
    panel.appendChild(signal);

    registerYukeAnimation(signal.animate([
        { opacity: 0.85, transform: 'translate(-50%, -50%) scale(1)' },
        { opacity: 0.85, transform: `translate(calc(-50% + ${dx * 0.84}px), calc(-50% + ${dy * 0.84}px)) scale(0.86)`, offset: 0.66 },
        { opacity: 0, transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.48)` },
    ], { duration: 490, easing: 'cubic-bezier(0.2, 0.72, 0.32, 1)' }), () => signal.remove());

    registerYukeAnimation(icon.animate([
        { transform: 'scale(1)' },
        { transform: 'scale(1.12)' },
        { transform: 'scale(1)' },
    ], { duration: 150, delay: 350, easing: 'ease-out' }));
}

function updateCourseText(node, value) {
    const text = String(value);
    if (node && node.textContent !== text) node.textContent = text;
}

function renderDiscovery(snap) {
    const events = (snap.logs || []).filter(entry => entry.event === 'discover' && entry.task_id != null).slice(-3);
    const discovered = Number(snap.discovered) || 0;
    updateCourseText($('discovered'), discovered);
    updateCourseText($('scanPhase'), discovered ? '正在把已发现的内容加入任务队列' : '正在读取课程章节');
    const recent = $('scanRecent');
    recent.hidden = events.length === 0;
    const markup = events.map(entry => `<li>${esc(entry.msg)}</li>`).join('');
    if (recent.dataset.markup !== markup) {
        recent.innerHTML = markup;
        recent.dataset.markup = markup;
    }
}

function render(snap) {
    const previousState = lastRenderedState;
    const stateChanged = previousState !== snap.state;
    const terminalTransition = previousState === 'running' && ['finished', 'stopped', 'error'].includes(snap.state);
    const terminalOrigin = terminalTransition ? captureYukeTerminalOrigin() : null;
    if (stateChanged) {
        activeYukeAnimations.forEach(animation => animation.cancel());
        activeYukeAnimations = [];
        if (terminalTransition || snap.state === 'idle') {
            document.querySelector('.yk-exec')?.classList.remove('yk-run-activating');
        }
    }

    stopRequested = snap.state === 'running' && (Boolean(snap.stop_requested) || stopRequested);
    const label = stopRequested ? '正在暂停' : (STATE_LABEL[snap.state] || snap.state);
    lastSnapshot = snap;
    lastRenderedState = snap.state;
    document.body.dataset.view = snap.state;
    document.body.dataset.yukeState = snap.state;
    document.documentElement.dataset.yukeState = snap.state;
    updateCourseText($('stateText'), label);
    $('stateBadge').className = 'state-badge ' + snap.state;
    const host = snap.params_masked?.platform_host;
    if (host && PLATFORM_GUIDES[host]) updateCourseText($('mockBadge'), PLATFORM_GUIDES[host].label);

    const total = Number(snap.stats?.total) || 0;
    const done = ['done', 'skipped', 'failed'].reduce((count, key) => count + (Number(snap.stats?.[key]) || 0), 0);
    const progress = total ? Math.min(100, done / total * 100) : 0;
    updateCourseText($('runProgressDone'), done);
    updateCourseText($('runProgressTotal'), total);
    $('runProgressBar').style.width = progress + '%';
    // “已处理”混算完成/跳过/失败，必须分项展示，否则失败也会被读成完成。
    const failed = Number(snap.stats?.failed) || 0;
    const breakdownBox = $('runProgressBreakdown');
    if (breakdownBox) {
        const breakdown = [
            ['完成', Number(snap.stats?.done) || 0, ''],
            ['跳过', Number(snap.stats?.skipped) || 0, ''],
            ['失败', failed, failed ? 'is-failed' : ''],
        ].filter(([, count]) => count > 0)
            .map(([name, count, cls]) => `<span class="${cls}">${name} ${count}</span>`);
        setCourseMarkup(breakdownBox, breakdown.join(''));
        breakdownBox.hidden = breakdown.length === 0;
    }
    updateCourseText($('runPanelState'), label);
    $('runPanelState').className = 'yk-run-state ' + snap.state;
    updateCourseText($('timelineCount'), total + ' 项');

    $('configPanel').hidden = snap.state !== 'idle';
    $('scanPanel').hidden = snap.state !== 'analyzing';
    $('consolePanel').hidden = !['ready', 'running', 'finished', 'stopped', 'error'].includes(snap.state);
    if (snap.state === 'analyzing') renderDiscovery(snap);

    if (!$('consolePanel').hidden) {
        renderTimeline(snap.tasks || [], stateChanged);
        renderExec(snap);
        renderActions(snap);
        renderTerminal(snap);
    }
    renderLogs((snap.logs || []).slice(-200));

    if (terminalTransition) requestAnimationFrame(() => {
        if (lastRenderedState === snap.state) animateYukeTerminalTransition(snap.state, terminalOrigin);
    });
}

function renderTimeline(tasks, stateChanged) {
    const sameStructure = tasks.length === timelineTasks.length && tasks.every((task, i) => {
        const previous = timelineTasks[i];
        return task.id === previous.id && task.name === previous.name && task.kind === previous.kind && task.chapter === previous.chapter;
    });
    let changed = stateChanged;
    if (sameStructure) {
        tasks.forEach((task, i) => {
            const previous = timelineTasks[i];
            if (task.status !== previous.status) {
                timelineRows[i].className = 'tl-node ' + task.status;
                changed = true;
            }
            if (task.pct !== previous.pct) {
                timelineRows[i].lastElementChild.textContent = task.pct + '%';
                changed = true;
            }
        });
    } else {
        let chapter = '';
        const rows = [];
        if (tasks.length) rows.push('<li class="timeline-energy" aria-hidden="true"><i></i></li>');
        tasks.forEach((task, i) => {
            if (task.chapter !== chapter) {
                chapter = task.chapter;
                rows.push(`<li class="tl-section"><span>${esc(chapter || '未分章')}</span></li>`);
            }
            const kind = task.kind === 'video' ? 'Video' : (task.kind === 'richtext' ? 'Text' : esc(task.kind || 'Task'));
            rows.push(`<li class="tl-node ${esc(task.status)}" data-task-index="${i}">
                <span class="dot"></span>
                <span class="tl-kind">${kind} ${String(i + 1).padStart(2, '0')}</span>
                <span class="tl-name">${esc(task.name)}</span>
                <span class="tl-pct">${esc(task.pct)}%</span>
            </li>`);
        });
        const timeline = $('timeline');
        timeline.innerHTML = rows.join('');
        timelineRows = timeline.querySelectorAll('.tl-node');
        changed = true;
    }
    timelineTasks = tasks;
    if (changed) scheduleTimelineEnergy();
}

function scheduleTimelineEnergy() {
    if (!courseConsoleActive || document.hidden || timelineFrame || !timelineRows.length) return;
    timelineFrame = window.requestAnimationFrame(() => {
        timelineFrame = 0;
        if (courseConsoleActive && !document.hidden && !$('consolePanel').hidden) syncTimelineEnergy(timelineTasks);
    });
}

function syncTimelineEnergy(tasks) {
    const timeline = $('timeline');
    const energy = timeline.querySelector('.timeline-energy');
    if (!energy || !timelineRows.length) return;

    const terminalStates = new Set(['completed', 'skipped', 'failed']);
    let activeIndex = tasks.findIndex(task => task.status === 'running');
    if (activeIndex < 0) activeIndex = tasks.findIndex(task => task.status === 'stopped');
    if (activeIndex < 0) activeIndex = tasks.findIndex(task => task.status === 'pending');

    let targetIndex = activeIndex;
    let fraction = 0;
    if (activeIndex >= 0) {
        fraction = Math.max(0, Math.min(1, (Number(tasks[activeIndex].pct) || 0) / 100));
    } else {
        targetIndex = tasks.length - 1;
        fraction = 1;
    }

    if (activeIndex >= 0 && tasks[activeIndex].status === 'pending') {
        const lastTerminal = tasks.reduce((last, task, index) => terminalStates.has(task.status) ? index : last, -1);
        if (lastTerminal >= 0) {
            targetIndex = lastTerminal;
            fraction = 1;
        }
    }

    const target = timelineRows[Math.max(0, targetIndex)];
    const startY = target.offsetTop + 6;
    const endY = target.offsetTop + Math.max(6, target.offsetHeight - 6);
    const headY = startY + (endY - startY) * fraction;
    energy.style.height = `${Math.max(0, Math.round(headY - 8))}px`;
    energy.classList.toggle('is-moving', document.body.dataset.view === 'running');

    const focusTask = activeIndex >= 0 ? tasks[activeIndex] : null;
    const focusKey = focusTask ? String(focusTask.id) : '';
    if (focusKey && focusKey !== lastTimelineFocusKey && document.body.dataset.view === 'running') {
        lastTimelineFocusKey = focusKey;
        const visibleTop = timeline.scrollTop + 24;
        const visibleBottom = timeline.scrollTop + timeline.clientHeight - 24;
        if (target.offsetTop < visibleTop || target.offsetTop + target.offsetHeight > visibleBottom) {
            timeline.scrollTo({
                top: Math.max(0, target.offsetTop - timeline.clientHeight * 0.38),
                behavior: yukePrefersReducedMotion() ? 'auto' : 'smooth'
            });
        }
    }
}

function setCourseMarkup(node, markup) {
    if (node._courseMarkup === markup) return;
    node._courseMarkup = markup;
    node.innerHTML = markup;
}

function renderExec(snap) {
    const ready = snap.state === 'ready';
    const running = snap.state === 'running';
    $('execCurrent').hidden = !ready && !running;
    $('execWorkers').hidden = !running;
    if (!ready && !running) return;

    updateCourseText($('currentTaskTitle'), ready ? '分析结果' : '当前任务');
    const cur = pickCurrent(snap);
    if (running && cur) {
        setCourseMarkup($('curBody'), `
            <div class="yk-task-card">
                <div class="yk-task-meta">
                    <span class="cur-chapter">${esc(cur.chapter)}</span>
                    <span class="cur-kind">${cur.kind === 'video' ? '视频' : cur.kind === 'richtext' ? '图文' : esc(cur.kind)}</span>
                </div>
                <div class="yk-task-head">
                    <strong class="cur-name">${esc(cur.name)}</strong>
                    <span class="yk-task-live">${stopRequested ? '正在暂停' : '进行中'}</span>
                </div>
                <div class="yk-task-progress">
                    <div class="cur-bar"><i style="width:${cur.pct}%"></i></div>
                    <span class="cur-pct">${cur.pct}%</span>
                </div>
             </div>`);
    } else if (ready) {
        const tasks = snap.tasks || [];
        const videos = tasks.filter(task => task.kind === 'video').length;
        const texts = tasks.filter(task => task.kind === 'richtext').length;
        setCourseMarkup($('curBody'), tasks.length
            ? `<div class="yk-ready-overview">
                    <div class="yk-ready-copy"><strong>${tasks.length} 项可以开始执行</strong></div>
                    <div class="yk-ready-facts"><span><b>${videos}</b> 视频</span><i></i><span><b>${texts}</b> 图文</span></div>
               </div>`
            : emptyConsoleState('未发现可执行任务', '请核对课程参数后重新分析。'));
    } else {
        setCourseMarkup($('curBody'), emptyConsoleState(
            stopRequested ? '正在保存当前进度' : '正在准备任务',
            stopRequested ? '保存后可以继续执行。' : '任务开始后将在这里显示进度。'));
    }

    if (running) {
        const workers = snap.workers || [];
        setCourseMarkup($('workersBox'), workers.length ? workers.map(worker => `
            <div class="worker-row">
                <div class="worker-row-head">
                    <span class="worker-dot" aria-hidden="true"></span>
                    <span class="worker-name">${esc(worker.name)}</span>
                    <span class="w-pct">${worker.pct}%</span>
                </div>
                <div class="w-bar"><i style="width:${worker.pct}%"></i></div>
            </div>`).join('') : emptyConsoleState('等待分配任务', ''));
    }
}

function pickCurrent(snap) {
    if (snap.current) {
        return (snap.tasks || []).find(task => task.id === snap.current.id) || null;
    }
    const running = (snap.tasks || []).filter(task => task.status === 'running');
    return running.length ? running.reduce((a, b) => (b.pct >= a.pct ? b : a)) : null;
}

function renderActions(snap) {
    const box = $('execActions');
    const busy = pendingCommand ? ' disabled' : '';
    const reset = (label, style = 'btn-outline') =>
        `<button type="button" class="btn ${style}" onclick="doReset()"${busy}>${label}</button>`;
    const start = (label) =>
        `<button type="button" class="btn btn-primary yk-btn-start" onclick="doStart()"${busy}>${label}</button>`;
    let markup = '';

    if (snap.state === 'ready') {
        markup = reset('修改配置');
        if (snap.stats?.queued > 0) markup += start(pendingCommand === 'start' ? '正在启动…' : '开始执行');
    } else if (snap.state === 'running') {
        markup = stopRequested || pendingCommand === 'stop'
            ? '<button type="button" class="btn btn-outline" disabled>正在暂停…</button>'
            : '<button type="button" class="btn btn-outline" id="btnStop" onclick="doStop()">暂停执行</button>';
    } else if (snap.state === 'stopped') {
        markup = reset('重新配置');
        if ((snap.stats?.queued || 0) + (snap.stats?.stopped || 0) > 0) {
            markup += start(pendingCommand === 'start' ? '正在继续…' : '继续执行');
        }
    } else if (snap.state === 'finished') {
        markup = reset('配置下一门课', 'btn-primary');
    } else if (snap.state === 'error') {
        markup = reset('返回配置', 'btn-primary');
    }
    setCourseMarkup(box, markup);
}

function renderTerminal(snap) {
    const element = $('terminalBanner');
    const state = snap.state;
    element.hidden = !['finished', 'stopped', 'error'].includes(state);
    if (element.hidden) return;

    const summary = snap.summary || {};
    const remaining = (snap.stats?.queued || 0) + (snap.stats?.stopped || 0);
    const [tone, icon, title, detail] = state === 'finished' ? [
        'ok', '✓', '课程任务已结束',
        `完成 ${summary.completed || 0} 项，跳过 ${summary.skipped || 0} 项，失败 ${summary.failed || 0} 项。`,
    ] : state === 'stopped' ? [
        'warn', 'Ⅱ', '执行已暂停',
        remaining ? `当前进度已保留，还有 ${remaining} 项可继续执行。` : '当前进度已保留，队列中已无待执行任务。',
    ] : ['bad', '×', '执行出现异常', snap.error || '请检查课程配置。'];
    element.className = 'terminal-banner ' + tone;
    setCourseMarkup(element, `<span class="terminal-icon" aria-hidden="true">${icon}</span><div><strong>${title}</strong><small>${esc(detail)}</small></div>`);
}

function renderLogs(logs) {
    const badge = $('logCount');
    if (badge) badge.textContent = `${logs.length} 条`;
    const tail = $('logTail');
    if (!tail) return;
    const key = logs.length + ':' + (logs.length ? logs[logs.length - 1].ts : '');
    if (key === renderLogs._k) return;
    renderLogs._k = key;
    const recent = logs.slice(-6);
    if (!recent.length) {
        tail.innerHTML = '<span class="t-empty">暂无日志 —— 分析课程后此处实时滚动显示</span>';
        return;
    }
    // 最新在最下方（终端惯例），透明度自下而上递减：最新最深、越旧越淡
    tail.innerHTML = recent.map((l, i) => {
        const fade = 0.30 + 0.70 * ((i + 1) / recent.length);   // 0.30 → 1.0
        const lvl = l.level === 'error' ? 'lg-error' : (l.level === 'warn' ? 'lg-warn' : '');
        return `<div class="t-line" style="opacity:${fade.toFixed(2)}">` +
               `<span class="t-ts">${new Date(l.ts * 1000).toLocaleTimeString()}</span>` +
               `<span class="t-lv ${lvl}">${esc(l.level.toUpperCase())}</span>` +
               `<span class="t-msg">${esc(l.msg || l.event)}</span></div>`;
    }).join('');
}

function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g,
        c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function initMotionDisclosure(details) {
    if (!details || details.dataset.motionReady === '1') return;
    const summary = details.querySelector(':scope > summary');
    if (!summary) return;
    details.dataset.motionReady = '1';
    summary.addEventListener('click', event => {
        if (yukePrefersReducedMotion() || typeof details.animate !== 'function') return;
        event.preventDefault();
        const closing = details.open;
        const startHeight = details.getBoundingClientRect().height || summary.getBoundingClientRect().height;
        if (!closing) details.open = true;
        const endHeight = closing ? summary.getBoundingClientRect().height : details.scrollHeight;
        const content = summary.nextElementSibling;

        if (details._heightMotion) details._heightMotion.cancel();
        if (details._contentMotion) details._contentMotion.cancel();
        const token = {};
        details._motionToken = token;
        details.classList.add('is-disclosure-animating');

        const heightMotion = details.animate([
            { height: `${startHeight}px` },
            { height: `${endHeight}px` }
        ], {
            duration: closing ? 190 : 270,
            easing: closing ? 'cubic-bezier(0.4, 0, 1, 1)' : 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'both'
        });
        details._heightMotion = heightMotion;
        if (content && typeof content.animate === 'function') {
            details._contentMotion = content.animate(closing ? [
                { opacity: 1, transform: 'translateY(0)' },
                { opacity: 0, transform: 'translateY(-5px)' }
            ] : [
                { opacity: 0, transform: 'translateY(-7px)' },
                { opacity: 1, transform: 'translateY(0)' }
            ], {
                duration: closing ? 130 : 220,
                delay: closing ? 0 : 38,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                fill: 'both'
            });
        }
        heightMotion.finished.catch(function () {}).finally(function () {
            if (details._motionToken !== token) return;
            if (closing) details.open = false;
            details.classList.remove('is-disclosure-animating');
            details._motionToken = null;
            details._heightMotion = null;
            details._contentMotion = null;
            try { heightMotion.cancel(); } catch (e) {}
        });
    });
}

function initYukeDisclosures() {
    document.querySelectorAll('.run-params, .yk-log-disclosure').forEach(initMotionDisclosure);
}

// ---------------- 启动 ----------------

function fillDemoParams() {
    const demo = {
        f_classroom_id: 'demo-classroom-001',
        f_sign: 'demo-sign',
        f_university_id: 'demo-uv-001',
        f_csrf_token: 'demo-csrf-token',
        f_session_id: 'demo-session-id',
    };
    for (const [id, val] of Object.entries(demo)) {
        const el = document.getElementById(id);
        if (el) el.value = val;
    }
    flashCfg('已填入演示参数（离线 Mock，不会访问真实网络）');
}

function initCourseConsole() {
    loadRunParams();
    initYukeDisclosures();
    const rememberBox = $('f_remember_auth');
    if (rememberBox) rememberBox.addEventListener('change', saveRunParams);
    updatePlatformGuide();
    window.addEventListener('resize', scheduleTimelineEnergy);
    document.addEventListener('visibilitychange', syncCoursePolling);
    // ?layoutdebug=1：把关键元素渲染坐标写入标题（布局自检/回归用）
    if (new URLSearchParams(location.search).has('layoutdebug')) {
        setTimeout(() => {
            const r = (sel) => {
                const e = document.querySelector(sel);
                if (!e) return null;
                const b = e.getBoundingClientRect();
                return { top: +b.top.toFixed(1), bottom: +b.bottom.toFixed(1), left: +b.left.toFixed(1), right: +b.right.toFixed(1) };
            };
            document.title = 'LD ' + JSON.stringify({
                actions: r('.exec-actions'), term: r('.term'),
                logs: r('.yk-logs'), timeline: r('.yk-timeline-wrap'),
                side: r('.yk-side'), cfgCard: r('.cfg-card'),
                state: document.body.dataset.view,
            });
        }, 1500);
    }
}

function syncCoursePolling() {
    stopPolling();
    statusRequestId++;
    if (!courseConsoleActive || document.hidden) return;
    renderNow();
    startPolling();
    scheduleTimelineEnergy();
}

function setCourseConsoleActive(active) {
    if (courseConsoleActive === active) return;
    courseConsoleActive = active;
    if (active && !courseConsoleInitialized) {
        initCourseConsole();
        courseConsoleInitialized = true;
    }
    syncCoursePolling();
}

if (!$('view-yuketang')) setCourseConsoleActive(true);

// 显式挂载到 window
window.setCourseConsoleActive = setCourseConsoleActive;
window.fillDemoParams = fillDemoParams;
window.loadRunParams = loadRunParams;
window.saveRunParams = saveRunParams;
window.updatePlatformGuide = updatePlatformGuide;
