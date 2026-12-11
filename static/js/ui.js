// ui.js — 界面基础能力：主题切换、通用弹窗
'use strict';

function setTheme(theme) {
    currentTheme = theme;
    document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    const toggleBtns = document.querySelectorAll('.theme-toggle, .theme-btn');
    toggleBtns.forEach(btn => {
        if (window.UI) {
            btn.innerHTML = UI.icon(theme === 'dark' ? 'sun' : 'moon');
        }
    });
    // 同步到 pywebview 桌面原生标题栏 DWM，确保无黑框
    if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.set_theme === 'function') {
        window.pywebview.api.set_theme(theme === 'dark');
    }
}

function toggleTheme() {
    const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';

    const apply = () => {
        setTheme(nextTheme);
        saveToLocalStorage({ includeBank: false });
    };

    const reduceMotion = typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) {
        apply();
        return;
    }

    if (typeof document.startViewTransition === 'function') {
        const root = document.documentElement;
        const source = document.activeElement && document.activeElement !== document.body
            ? document.activeElement : null;
        const sourceRect = source && typeof source.getBoundingClientRect === 'function'
            ? source.getBoundingClientRect() : null;
        const originX = sourceRect && sourceRect.width > 0
            ? sourceRect.left + sourceRect.width / 2 : window.innerWidth / 2;
        const originY = sourceRect && sourceRect.height > 0
            ? sourceRect.top + sourceRect.height / 2 : window.innerHeight / 2;
        const radius = Math.hypot(
            Math.max(originX, window.innerWidth - originX),
            Math.max(originY, window.innerHeight - originY)
        );
        root.style.setProperty('--theme-origin-x', `${Math.round(originX)}px`);
        root.style.setProperty('--theme-origin-y', `${Math.round(originY)}px`);
        root.style.setProperty('--theme-reveal-radius', `${Math.ceil(radius)}px`);
        root.classList.add('theme-transitioning');
        const transition = document.startViewTransition(apply);
        transition.finished.catch(() => {}).finally(() => {
            root.classList.remove('theme-transitioning');
            root.style.removeProperty('--theme-origin-x');
            root.style.removeProperty('--theme-origin-y');
            root.style.removeProperty('--theme-reveal-radius');
        });
    } else {
        document.documentElement.classList.add('theme-transition-fallback');
        apply();
        setTimeout(() => {
            document.documentElement.classList.remove('theme-transition-fallback');
        }, 260);
    }
}

/**
 * 通用弹窗。
 * @param {string} title 标题
 * @param {string} msg 正文 HTML
 * @param {Function|null} onConfirm 单确认按钮回调（自动关闭弹窗）
 * @param {Array|null} buttons 自定义按钮 [{label, cls, action}]
 */
/**
 * 关闭当前弹窗（带流体收缩与反向背景焦点过渡动画）
 * @param {HTMLElement} [el]
 */
function closeModal(el) {
    // 仅针对动态创建的弹窗；常驻层（如历史进度 progress-dialog-overlay）不在此列
    const overlay = el ? (el.classList && el.classList.contains('modal-overlay') ? el : el.closest('.modal-overlay'))
                       : document.querySelector('.modal-overlay:not(.progress-dialog-overlay)');
    if (!overlay || overlay._closing) return;
    overlay._closing = true;
    overlay.classList.add('closing');
    const returnFocus = overlay._returnFocus;
    setTimeout(() => {
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        if (returnFocus && typeof returnFocus.focus === 'function') returnFocus.focus();
    }, 170);
}

/**
 * 通用弹窗（支持 Origin-Aware 从源按钮生长）。
 * @param {string} title 标题
 * @param {string} msg 正文 HTML
 * @param {Function|null} onConfirm 单确认按钮回调（自动关闭弹窗）
 * @param {Array|null} buttons 自定义按钮 [{label, cls, action}]
 * @param {HTMLElement|null} triggerEl 触发源元素（用于原点计算）
 */
function showModal(title, msg, onConfirm, buttons, triggerEl) {
    // 只清理动态弹窗；常驻的 #progressOverlay 已用专属 class，不会命中
    const existing = document.querySelector('.modal-overlay:not(.progress-dialog-overlay)');
    if (existing) existing.remove();

    // 确定动效原点 (Origin-Aware Expand)
    let originPoint = null;
    const src = triggerEl || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
    if (src && typeof src.getBoundingClientRect === 'function') {
        const r = src.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
            originPoint = {
                x: Math.round(r.left + r.width / 2),
                y: Math.round(r.top + r.height / 2)
            };
        }
    }

    let footerHTML;
    if (buttons) {
        footerHTML = '<div class="modal-footer">' + buttons.map((b, i) =>
            `<button class="btn ${b.cls || 'btn-outline'} btn-sm" id="modalBtn${i}">${b.label}</button>`
        ).join('') + '</div>';
    } else if (onConfirm) {
        footerHTML = `<div class="modal-footer">
             <button class="btn btn-outline btn-sm" onclick="closeModal(this)">取消</button>
             <button class="btn btn-primary btn-sm" id="modalConfirmBtn">确认</button>
           </div>`;
    } else {
        footerHTML = `<div class="modal-footer">
             <button class="btn btn-primary btn-sm" onclick="closeModal(this)">确定</button>
           </div>`;
    }

    const iconClose = window.UI ? UI.icon('x') : '&times;';
    const modalSizeCls = msg.includes('stats-dashboard') ? 'modal-stats' : 'modal-sm';
    const div = document.createElement('div');
    div.innerHTML = `
        <div class="modal-overlay" role="presentation" onclick="closeModal(this)">
            <div class="modal ${modalSizeCls}" role="dialog" aria-modal="true" style="--modal-origin: center center;" onclick="event.stopPropagation()">
                <div class="modal-header">
                    <h3>${title}</h3>
                    <button class="modal-close" type="button" aria-label="关闭对话框" onclick="closeModal(this)">${iconClose}</button>
                </div>
                <div class="modal-body">${msg}</div>
                ${footerHTML}
            </div>
        </div>`;
    const overlayNode = div.firstElementChild;
    overlayNode._returnFocus = src;
    document.body.appendChild(overlayNode);

    // transform-origin 使用弹窗自身坐标系；把触发控件的屏幕坐标换算后再应用。
    if (originPoint && typeof overlayNode.querySelector === 'function') {
        const modalNode = overlayNode.querySelector('.modal');
        if (modalNode && typeof modalNode.getBoundingClientRect === 'function') {
            const modalRect = modalNode.getBoundingClientRect();
            modalNode.style.setProperty('--modal-origin',
                `${originPoint.x - modalRect.left}px ${originPoint.y - modalRect.top}px`);
        }
    }

    if (typeof overlayNode.addEventListener === 'function') {
        overlayNode.addEventListener('keydown', event => {
            if (event.key === 'Escape') closeModal(overlayNode);
        });
    }
    if (typeof overlayNode.querySelector === 'function' && typeof window.requestAnimationFrame === 'function') {
        const initialFocus = overlayNode.querySelector('.modal-footer .btn-primary, .modal-close, button');
        if (initialFocus && typeof initialFocus.focus === 'function') {
            window.requestAnimationFrame(() => initialFocus.focus());
        }
    }

    if (buttons) {
        buttons.forEach((b, i) => {
            document.getElementById('modalBtn' + i).addEventListener('click', () => { b.action(); });
        });
    } else if (onConfirm) {
        document.getElementById('modalConfirmBtn').addEventListener('click', () => {
            onConfirm();
            closeModal(overlayNode);
        });
    }
}

// 显式挂载到 window，保证内联 onclick 与跨模块调用稳定
window.setTheme = setTheme;
window.toggleTheme = toggleTheme;
window.showModal = showModal;
window.closeModal = closeModal;

