// main.js — 应用入口：启动恢复、事件绑定、键盘快捷键
'use strict';

/** 仅在可见练习面板、且键盘未被输入控件或弹层占用时响应。 */
function canUsePracticeShortcut(e) {
    if (currentMode === 'idle' || e.defaultPrevented || e.isComposing || e.keyCode === 229) return false;
    // Alt 导航交给 app-shell；其余组合键交给浏览器/输入控件。
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
    const isEditing = el => el && (el.isContentEditable ||
        (typeof el.closest === 'function' && el.closest('input, textarea, select, [role="textbox"]')));
    if (isEditing(e.target) || isEditing(document.activeElement)) return false;

    const isVisible = el => {
        if (!el || el.hidden || el.getClientRects().length === 0) return false;
        const style = window.getComputedStyle(el);
        return style.display !== 'none' && style.visibility !== 'hidden' && style.visibility !== 'collapse';
    };
    const panel = document.getElementById('view-practice');
    if (!panel || !panel.classList.contains('active') || !isVisible(panel)) return false;
    if (window.AppShell && typeof window.AppShell.getCurrentView === 'function' &&
        window.AppShell.getCurrentView() !== 'practice') return false;

    // 动态弹窗、常驻历史进度、题库/导入/格式说明及移动端遮罩。
    const layers = document.querySelectorAll('.modal-overlay, .progress-dialog-overlay, ' +
        '.bank-select-screen, .import-screen, .legal-overlay, .drawer-overlay.active, ' +
        'dialog[open], [aria-modal="true"]');
    return !Array.from(layers).some(isVisible);
}

document.addEventListener('keydown', function (e) {
    if (!canUsePracticeShortcut(e)) return;
    if (e.key === 'ArrowRight' || e.key === 'n') {
        e.preventDefault();
        const q = practiceQuestions[currentQuestionIndex];
        if (q && answeredMap[q.id]) nextQuestion();
    }
    if (e.key === 'ArrowLeft' || e.key === 'p') {
        e.preventDefault();
        if (currentQuestionIndex > 0) {
            currentQuestionIndex--;
            renderCurrentQuestion();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }
    const num = parseInt(e.key);
    if (num >= 1 && num <= 9) {
        const q = practiceQuestions[currentQuestionIndex];
        if (q && q.type !== 'matching' && !answeredMap[q.id] && num <= q.opts.length) {
            e.preventDefault();
            selectOption(q.id, num - 1, q.type);
        }
    }
});

/**
 * 首页点击“继续练习”快捷动作：记忆题库直达练习，未加载时从 localStorage 恢复或弹窗
 */
function resumeHomePractice() {
    if (!allQuestions.length) restorePracticeSession();
    if (window.AppShell && typeof window.AppShell.navigate === 'function') {
        window.AppShell.navigate('practice');
    } else if (allQuestions.length) {
        startPractice();
    } else {
        showBankSelectScreen();
    }
}
window.resumeHomePractice = resumeHomePractice;

function restorePracticeSession() {
    const name = loadFromLocalStorage();
    if (!name) return;
    initAllQuestions();
    if (!allQuestions.length) return;

    tabsIntroPending = false;
    renderSectionTabs();
    const title = document.getElementById('appTitle');
    if (title) title.textContent = name;
    updateStats();
}

function initWorkbench() {
    // 首套路由在存档恢复后启动，选择层与题卡因此只渲染一次。
    restorePracticeSession();
    const urlTheme = new URLSearchParams(location.search).get('theme');
    const savedTheme = localStorage.getItem('quiz_theme');
    setTheme(urlTheme === 'dark' || urlTheme === 'light' ? urlTheme : (savedTheme || currentTheme));
    const savedThreshold = parseInt(localStorage.getItem('quiz_settings_threshold'), 10);
    if (savedThreshold) {
        removalThreshold = savedThreshold;
        const threshEl = document.getElementById('removeThreshold');
        if (threshEl) threshEl.value = savedThreshold;
    }
    window.AppShell.init();
}

if (document.readyState === 'interactive' || document.readyState === 'complete') {
    initWorkbench();
} else {
    document.addEventListener('DOMContentLoaded', initWorkbench, { once: true });
}
