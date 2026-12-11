// navigation.js — 分类标签页（含箭头展开抽屉）、翻页、侧边栏导航、错题筛选联动
'use strict';

function buildSectionTabsHtml() {
    const aq = window.allQuestions || (typeof allQuestions !== 'undefined' ? allQuestions : []);
    const ai = window.answeredIds || (typeof answeredIds !== 'undefined' ? answeredIds : new Set());
    const qb = window.questionBank || (typeof questionBank !== 'undefined' ? questionBank : {});
    const wr = window.wrongRecords || (typeof wrongRecords !== 'undefined' ? wrongRecords : {});
    const secKey = window.currentSection || (typeof currentSection !== 'undefined' ? currentSection : 'all');
    const reviewEnabled = (window.wrongReviewEnabled !== undefined ? window.wrongReviewEnabled : (typeof wrongReviewEnabled !== 'undefined' ? wrongReviewEnabled : true));

    const allUnanswered = aq.filter(q => !ai.has(q.id)).length;
    let html = `<button class="section-tab ${secKey === 'all' ? 'active' : ''}" data-section="all" onclick="switchSection('all')">全部题库<span class="badge">${allUnanswered}</span></button>`;
    for (const [key, sec] of Object.entries(qb)) {
        const unansweredCount = (sec.questions || []).filter(q => !ai.has(q.id)).length;
        html += `<button class="section-tab ${secKey === key ? 'active' : ''}" data-section="${key}" onclick="switchSection('${key}')">${sec.label}<span class="badge">${unansweredCount}</span></button>`;
    }
    const wrongCount = Object.keys(wr).length;
    if ((wrongCount > 0 && reviewEnabled) || secKey === '__wrong__') {
        const iconRepeat = window.UI ? UI.icon('repeat') : '';
        html += `<button class="section-tab ${secKey === '__wrong__' ? 'active' : ''}" data-section="__wrong__" onclick="switchSection('__wrong__')">${iconRepeat} 错题复习<span class="badge">${wrongCount}</span></button>`;
    }
    return html;
}

var tabsIntroPending = window.tabsIntroPending = (typeof window.tabsIntroPending !== 'undefined' ? window.tabsIntroPending : true);
let sectionGliderAnimation = null;

function navigationPrefersReducedMotion() {
    return typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function tabSpringResponse(progress) {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    const omega0 = Math.sqrt(180);
    const zeta = 16 / (2 * omega0);
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const time = progress * 0.62;
    return 1 - Math.exp(-zeta * omega0 * time) *
        (Math.cos(omegaD * time) + (zeta * omega0 / omegaD) * Math.sin(omegaD * time));
}

function readTabVisualBox(container) {
    const visual = container && (container.querySelector('.section-tab-glider') || container.querySelector('.section-tab.active'));
    if (!visual) return null;
    const containerRect = container.getBoundingClientRect();
    const rect = visual.getBoundingClientRect();
    return {
        x: rect.left - containerRect.left + container.scrollLeft,
        y: rect.top - containerRect.top + container.scrollTop,
        width: rect.width,
        height: rect.height
    };
}

function syncSectionTabGlider(container, animate, fromBox) {
    if (!container) return;
    const target = container.querySelector('.section-tab.active');
    if (!target) return;
    let glider = container.querySelector('.section-tab-glider');
    if (!glider) {
        glider = document.createElement('span');
        glider.className = 'section-tab-glider';
        glider.setAttribute('aria-hidden', 'true');
        container.appendChild(glider);
    }
    container.classList.add('has-tab-glider');

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const destination = {
        x: targetRect.left - containerRect.left + container.scrollLeft,
        y: targetRect.top - containerRect.top + container.scrollTop,
        width: targetRect.width,
        height: targetRect.height
    };
    const start = fromBox || readTabVisualBox(container) || destination;

    if (sectionGliderAnimation) sectionGliderAnimation.cancel();
    glider.style.transform = `translate3d(${destination.x}px, ${destination.y}px, 0)`;
    glider.style.width = `${destination.width}px`;
    glider.style.height = `${destination.height}px`;
    glider.style.opacity = '1';

    if (!animate || navigationPrefersReducedMotion() || typeof glider.animate !== 'function') return;
    glider.classList.remove('is-settling');
    void glider.offsetWidth;
    glider.classList.add('is-settling');
    const frames = [];
    const steps = 30;
    for (let index = 0; index <= steps; index++) {
        const offset = index / steps;
        const response = index === steps ? 1 : tabSpringResponse(offset);
        const x = start.x + (destination.x - start.x) * response;
        const y = start.y + (destination.y - start.y) * response;
        const width = start.width + (destination.width - start.width) * response;
        const height = start.height + (destination.height - start.height) * response;
        frames.push({ offset, transform: `translate3d(${x}px, ${y}px, 0)`, width: `${width}px`, height: `${height}px` });
    }
    const animation = glider.animate(frames, { duration: 340, easing: 'linear', fill: 'both' });
    sectionGliderAnimation = animation;
    animation.finished.catch(function () {}).finally(function () {
        if (sectionGliderAnimation === animation) {
            sectionGliderAnimation = null;
            try { animation.cancel(); } catch (e) {}
        }
    });
}

function animateSectionLanding(direction) {
    const container = document.getElementById('questionsContainer');
    const target = container && container.firstElementChild;
    if (!target || navigationPrefersReducedMotion() || typeof target.animate !== 'function') return;
    const distance = direction >= 0 ? 24 : -24;
    target.animate([
        { opacity: 0.12, transform: `translate3d(${distance}px, 0, 0) scale(0.992)` },
        { opacity: 1, transform: 'translate3d(-1px, 0, 0) scale(1)', offset: 0.82 },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' }
    ], { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

function renderSectionTabs() {
    const html = buildSectionTabsHtml();
    const row = document.getElementById('sectionTabs');
    const grid = document.getElementById('tabsDrawerGrid');
    const previousKey = row && row.querySelector('.section-tab.active')
        ? row.querySelector('.section-tab.active').dataset.section : null;
    const previousBox = readTabVisualBox(row);
    if (window.tabsIntroPending && row) {
        row.classList.add('tabs-intro');
        if (grid) grid.classList.add('tabs-intro');
        setTimeout(() => {
            if (row) row.classList.remove('tabs-intro');
            if (grid) grid.classList.remove('tabs-intro');
        }, 1100);
        window.tabsIntroPending = false;
        tabsIntroPending = false;
    }
    if (row) row.innerHTML = html;
    if (grid) grid.innerHTML = html;
    updateTabsUI();
    if (row) {
        const nextKey = row.querySelector('.section-tab.active')
            ? row.querySelector('.section-tab.active').dataset.section : null;
        window.requestAnimationFrame(() => syncSectionTabGlider(row, !!previousKey && previousKey !== nextKey, previousBox));
    }
}

/* ===== 标签溢出时的展开抽屉 ===== */
let tabsDrawerOpen = false;

function toggleTabsDrawer(state) {
    tabsDrawerOpen = (typeof state === 'boolean') ? state : !tabsDrawerOpen;
    const drawer = document.getElementById('tabsDrawer');
    const row = document.getElementById('sectionTabsRow');
    const btn = document.getElementById('tabsToggle');
    if (drawer) drawer.classList.toggle('open', tabsDrawerOpen);
    if (row) row.classList.toggle('open', tabsDrawerOpen);
    if (btn) btn.classList.toggle('open', tabsDrawerOpen);
}

/** 检测标签是否溢出：溢出才显示展开箭头与右缘渐隐提示 */
function updateTabsUI() {
    const row = document.getElementById('sectionTabsRow');
    const tabs = document.getElementById('sectionTabs');
    const btn = document.getElementById('tabsToggle');
    if (!row || !tabs || !btn) return;
    const overflow = tabs.scrollWidth > tabs.clientWidth + 4;
    btn.style.display = overflow ? 'flex' : 'none';
    row.classList.toggle('has-overflow', overflow);
    if (!overflow && tabsDrawerOpen) toggleTabsDrawer(false);
    if (tabs.querySelector('.section-tab-glider')) syncSectionTabGlider(tabs, false);
}

window.addEventListener('resize', updateTabsUI);

function switchSection(key) {
    const tabButtons = Array.from(document.querySelectorAll('#sectionTabs .section-tab[data-section]'));
    const previousIndex = tabButtons.findIndex(tab => tab.classList.contains('active'));
    const nextIndex = tabButtons.findIndex(tab => tab.dataset.section === key);
    const sectionDirection = previousIndex < 0 || nextIndex < 0 || nextIndex >= previousIndex ? 1 : -1;
    cleanupWrongRecords();
    currentSection = key;
    currentMode = 'idle';
    currentQuestionIndex = 0;
    practiceQuestions = [];
    answeredMap = {};
    if (tabsDrawerOpen) toggleTabsDrawer(false);   // 选完自动收回
    hideNotePanel();
    renderSectionTabs();
    const iconPlay = window.UI ? UI.icon('play') : '';
    document.getElementById('questionsContainer').innerHTML =
        `<div class="empty-state"><span class="es-icon">${iconPlay}</span><p>点击下方 <strong>"开始练习"</strong> 按钮开始做题</p></div>`;
    document.getElementById('btnStart').style.display = 'inline-flex';
    document.getElementById('btnStart').innerHTML = `${iconPlay} 开始练习`;
    document.getElementById('progressText').textContent = '准备开始练习';
    animateSectionLanding(sectionDirection);

    // 错题复习分类下显示筛选控件并调整底栏布局
    const isWrong = key === '__wrong__';
    const groupWrongFilters = document.getElementById('groupWrongFilters');
    const priorityLabel = document.getElementById('priorityLabel');
    const btnThresholdModal = document.getElementById('btnThresholdModal');
    const groupWrongReview = document.getElementById('groupWrongReview');
    const bottomBar = document.getElementById('bottomBar');

    if (groupWrongFilters) groupWrongFilters.style.display = isWrong ? 'inline-flex' : 'none';
    if (priorityLabel) priorityLabel.style.display = isWrong ? 'none' : 'inline-flex';
    if (btnThresholdModal) btnThresholdModal.style.display = isWrong ? 'none' : 'inline-flex';
    if (groupWrongReview && isWrong) groupWrongReview.style.display = 'none';
    if (bottomBar) bottomBar.classList.toggle('has-wrong-filters', isWrong);
    if (isWrong) {
        document.getElementById('btnStart').innerHTML = `${window.UI ? UI.icon('repeat') : ''} 开始复习`;
    }

    updateStats();
}

function onFilterChange() {
    // 在错题复习中修改筛选条件 → 回到准备状态重新选择
    if (currentSection === '__wrong__') {
        switchSection('__wrong__');
    }
}

function prevQuestion() {
    if (currentQuestionIndex > 0) {
        qAnimDir = 'prev';
        currentQuestionIndex--;
        renderCurrentQuestion();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function nextQuestion() {
    qAnimDir = 'next';
    if (document.getElementById('priorityNew').checked && currentMode === 'practice') {
        // 跳到下一道未做题
        let found = -1;
        for (let i = currentQuestionIndex + 1; i < practiceQuestions.length; i++) {
            if (!answeredIds.has(practiceQuestions[i].id)) { found = i; break; }
        }
        if (found === -1) {
            for (let i = 0; i < currentQuestionIndex; i++) {
                if (!answeredIds.has(practiceQuestions[i].id)) { found = i; break; }
            }
        }
        if (found === -1) {
            showAllDoneModal(practiceQuestions.length);
            return;
        }
        currentQuestionIndex = found;
        renderCurrentQuestion();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
        currentQuestionIndex++;
        if (currentQuestionIndex >= practiceQuestions.length) finishPractice();
        else { renderCurrentQuestion(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    }
}

let sidebarQuestions = null;
let sidebarActiveIndex = -1;
let sidebarItems = [];

function sidebarItemClass(id, active) {
    const result = answeredMap[id];
    let tone = 'gray';
    if (result === 'correct') tone = 'green';
    else if (result === 'wrong') tone = 'red';
    else if (answeredIds.has(id)) tone = wrongRecords[id]?.consecutiveCorrect === 0 ? 'red' : 'green';
    return `sidebar-item ${tone}${active ? ' active' : ''}`;
}

function invalidateQuestionSidebar() {
    sidebarQuestions = null;
}

function refreshSidebar() {
    const container = document.getElementById('sidebarContent');
    const index = currentQuestionIndex;
    if (sidebarQuestions !== practiceQuestions) {
        const items = practiceQuestions.map((q, i) =>
            `<div class="${sidebarItemClass(q.id, i === index)}" onclick="jumpToQuestion(${i})">${i + 1}</div>`
        );
        if (items.length > 64) {
            const blocks = [];
            // 让滚动浏览器只排版靠近视口的题号区块，保留整列的滚动距离。
            for (let start = 0; start < items.length; start += 64) {
                const block = items.slice(start, start + 64);
                blocks.push(`<div class="sidebar-block" style="--question-count:${block.length}">${block.join('')}</div>`);
            }
            container.innerHTML = blocks.join('');
        } else {
            container.innerHTML = items.join('') || '<div class="sidebar-empty">无题目</div>';
        }
        sidebarItems = container.querySelectorAll('.sidebar-item');
        sidebarQuestions = practiceQuestions;
    } else if (practiceQuestions[index]) {
        if (sidebarActiveIndex !== index) sidebarItems[sidebarActiveIndex]?.classList.remove('active');
        const item = sidebarItems[index];
        const className = sidebarItemClass(practiceQuestions[index].id, true);
        if (item.className !== className) item.className = className;
    }
    sidebarActiveIndex = index;
}

function jumpToQuestion(idx) {
    qAnimDir = '';
    currentQuestionIndex = idx;
    renderCurrentQuestion();
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 显式挂载到 window
window.switchSection = switchSection;
window.renderSectionTabs = renderSectionTabs;
window.toggleTabsDrawer = toggleTabsDrawer;
window.updateTabsUI = updateTabsUI;
window.onFilterChange = onFilterChange;
window.prevQuestion = prevQuestion;
window.nextQuestion = nextQuestion;
window.refreshSidebar = refreshSidebar;
window.jumpToQuestion = jumpToQuestion;

