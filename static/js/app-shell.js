/**
 * app-shell.js — 2026 统一桌面工作台外壳路由与视图控制器
 * 负责侧边栏状态流转、单页应用 (SPA) 零刷新切换、视图生命周期调度。
 */
(function () {
    'use strict';

    const AppShell = window.AppShell = window.AppShell || {};

    // 动态更新最大化/还原按钮的 SVG 图标
    window.updateMaximizeIcon = function (isMax) {
        const btn = document.querySelector('.win-caption-btn-max');
        if (!btn) return;
        if (isMax) {
            btn.title = '还原';
            btn.setAttribute('aria-label', '还原');
            btn.innerHTML = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1"><rect x="2.5" y="0.5" width="7" height="7"/><polyline points="0.5,2.5 0.5,9.5 7.5,9.5"/></svg>';
        } else {
            btn.title = '最大化';
            btn.setAttribute('aria-label', '最大化');
            btn.innerHTML = '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1"><rect x="0.5" y="0.5" width="9" height="9"/></svg>';
        }
    };

    // 暴露全局桌面控制函数（立即定义，杜绝后置未加载异常）
    window.desktopMinimize = function () {
        if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.minimize === 'function') {
            window.pywebview.api.minimize();
        }
    };
    window.desktopToggleMaximize = function () {
        if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.toggle_maximize === 'function') {
            window.pywebview.api.toggle_maximize().then(function (isMax) {
                if (typeof isMax === 'boolean') window.updateMaximizeIcon(isMax);
            }).catch(function () {});
        }
    };
    window.desktopClose = function () {
        if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.close === 'function') {
            window.pywebview.api.close();
        } else {
            window.close();
        }
    };

    const VIEW_CONFIG = {
        'home': { title: '工作台首页', subtitle: '学习概览与快捷入口' },
        'practice': { title: '题库练习', subtitle: '专注模式 · 沉浸答题' },
        'banks': { title: '题库管理', subtitle: '本地 JSON 题库管理与导入' },
        'review': { title: '错题复习', subtitle: '错题针对性巩固复习' },
        'stats': { title: '数据统计', subtitle: '练习数据与正确率分布' },
        'yuketang': { title: '课程控制台', subtitle: '雨课堂课程同步与任务监控' },
        'settings': { title: '系统设置', subtitle: '偏好配置与快捷键说明' }
    };
    const VIEW_ORDER = ['home', 'practice', 'banks', 'review', 'yuketang', 'stats', 'settings'];

    let currentActiveView = 'home';
    let navHistory = [];
    let navHistoryIndex = -1;
    let isNavigatingHistory = false;
    let activePanelAnimations = [];
    let viewMotionRequest = 0;
    let sidebarGliderAnimation = null;
    let courseAssets = null;
    let homeCourseTimer = null;
    let homeCourseRequest = null;

    function updateNavCapsuleState() {
        const backBtn = document.getElementById('navBackBtn');
        const fwdBtn = document.getElementById('navForwardBtn');
        const canGoBack = navHistoryIndex > 0;
        const canGoForward = navHistoryIndex < navHistory.length - 1;

        if (backBtn) {
            backBtn.disabled = !canGoBack;
            backBtn.classList.toggle('disabled', !canGoBack);
        }
        if (fwdBtn) {
            fwdBtn.disabled = !canGoForward;
            fwdBtn.classList.toggle('disabled', !canGoForward);
        }
    }

    function prefersReducedMotion() {
        return typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function springResponse(progress, stiffness, damping, mass) {
        if (progress <= 0) return 0;
        if (progress >= 1) return 1;
        const omega0 = Math.sqrt(stiffness / mass);
        const zeta = damping / (2 * Math.sqrt(stiffness * mass));
        const time = progress * 0.62;
        if (zeta < 1) {
            const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
            return 1 - Math.exp(-zeta * omega0 * time) *
                (Math.cos(omegaD * time) + (zeta * omega0 / omegaD) * Math.sin(omegaD * time));
        }
        return 1 - Math.exp(-omega0 * time) * (1 + omega0 * time);
    }

    function buildSpringFrames(distance, options) {
        const settings = options || {};
        const steps = settings.steps || 32;
        const stiffness = settings.stiffness || 165;
        const damping = settings.damping || 15;
        const mass = settings.mass || 1;
        const frames = [];
        for (let index = 0; index <= steps; index++) {
            const offset = index / steps;
            const response = index === steps ? 1 : springResponse(offset, stiffness, damping, mass);
            const opacityProgress = Math.min(1, offset / 0.58);
            frames.push({
                offset,
                opacity: 0.08 + 0.92 * opacityProgress,
                transform: `translate3d(${distance * (1 - response)}px, 0, 0) scale(${0.988 + 0.012 * response})`
            });
        }
        return frames;
    }

    function ensureSidebarGlider() {
        const sidebar = document.getElementById('appSidebar');
        const body = sidebar && sidebar.querySelector('.sidebar-body');
        if (!sidebar || !body) return null;
        let glider = body.querySelector('.sidebar-active-glider');
        if (!glider) {
            glider = document.createElement('span');
            glider.className = 'sidebar-active-glider';
            glider.setAttribute('aria-hidden', 'true');
            body.appendChild(glider);
            sidebar.classList.add('has-active-glider');
        }
        return glider;
    }

    function moveSidebarGlider(target, shouldAnimate) {
        const glider = ensureSidebarGlider();
        const body = glider && glider.parentElement;
        if (!glider || !body || !target) return;

        const bodyRect = body.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const targetY = targetRect.top - bodyRect.top;
        const targetHeight = targetRect.height;

        if (!glider._positioned || !shouldAnimate || prefersReducedMotion() ||
                typeof glider.animate !== 'function') {
            if (sidebarGliderAnimation) sidebarGliderAnimation.cancel();
            sidebarGliderAnimation = null;
            glider.style.transform = `translate3d(0, ${targetY}px, 0)`;
            glider.style.height = `${targetHeight}px`;
            glider.style.opacity = '1';
            glider._positioned = true;
            return;
        }

        const currentRect = glider.getBoundingClientRect();
        const currentY = currentRect.top - bodyRect.top;
        const currentHeight = currentRect.height || targetHeight;
        if (sidebarGliderAnimation) sidebarGliderAnimation.cancel();

        glider.style.transform = `translate3d(0, ${targetY}px, 0)`;
        glider.style.height = `${targetHeight}px`;
        glider.style.opacity = '1';
        glider.classList.remove('is-settling');
        void glider.offsetWidth;
        glider.classList.add('is-settling');

        const frames = [];
        const steps = 36;
        for (let index = 0; index <= steps; index++) {
            const offset = index / steps;
            const response = index === steps ? 1 : springResponse(offset, 185, 16, 1);
            const y = currentY + (targetY - currentY) * response;
            const height = currentHeight + (targetHeight - currentHeight) * response;
            frames.push({
                offset,
                transform: `translate3d(0, ${y}px, 0)`,
                height: `${height}px`
            });
        }
        const animation = glider.animate(frames, {
            duration: 330,
            easing: 'linear',
            fill: 'both'
        });
        sidebarGliderAnimation = animation;
        animation.finished.catch(function () {}).finally(function () {
            if (sidebarGliderAnimation === animation) {
                sidebarGliderAnimation = null;
                try { animation.cancel(); } catch (e) {}
            }
        });
    }

    /**
     * 导航到指定视图
     * @param {string} viewName 视图名称 (home|practice|banks|review|stats|yuketang|settings)
     * @param {object} [params={}] 额外参数
     */
    AppShell.navigate = function (viewName, params) {
        if (!VIEW_CONFIG[viewName]) viewName = 'home';
        const isStartup = params?.source === 'startup';
        const previousView = currentActiveView;
        const explicitDirection = params && params.direction;
        const previousOrder = VIEW_ORDER.indexOf(previousView);
        const nextOrder = VIEW_ORDER.indexOf(viewName);
        const direction = explicitDirection === 'back' || explicitDirection === 'forward'
            ? explicitDirection
            : (nextOrder < previousOrder ? 'back' : 'forward');
        const motionDirection = params && params.motionDirection === 'right' ? 'right' : 'left';
        currentActiveView = viewName;
        if (previousView === 'yuketang' && viewName !== 'yuketang') window.setCourseConsoleActive?.(false);
        if (previousView === 'home' && viewName !== 'home') stopHomeCourseRefresh();

        // 维护应用内导航历史栈
        if (!isNavigatingHistory) {
            if (navHistoryIndex < 0 || navHistory[navHistoryIndex] !== viewName) {
                navHistory = navHistory.slice(0, navHistoryIndex + 1);
                navHistory.push(viewName);
                navHistoryIndex = navHistory.length - 1;
            }
        }
        updateNavCapsuleState();

        const commitNavigation = function () {
            document.body.dataset.appView = viewName;
            document.documentElement.dataset.appView = viewName;

            // 1. 切换侧边栏活动态
            let activeSidebarItem = null;
            document.querySelectorAll('.sidebar-item[data-view]').forEach(item => {
                const isMatch = item.getAttribute('data-view') === viewName;
                item.classList.toggle('active', isMatch);
                if (isMatch) {
                    activeSidebarItem = item;
                    item.setAttribute('aria-current', 'page');
                } else {
                    item.removeAttribute('aria-current');
                }
            });
            moveSidebarGlider(activeSidebarItem, !isStartup && previousView !== viewName);

            // 2. 更新顶栏标题与副标
            const cfg = VIEW_CONFIG[viewName];
            const titleEl = document.getElementById('shellTitle');
            const subtitleEl = document.getElementById('shellSubtitle');
            if (titleEl) titleEl.textContent = cfg.title;
            if (subtitleEl) subtitleEl.textContent = cfg.subtitle;

            // 更新顶栏上下文操作按钮
            const actionBtn = document.getElementById('topbarActionBtn');
            if (actionBtn) {
                actionBtn.style.display = viewName === 'yuketang' || viewName === 'settings' ? 'none' : 'inline-flex';
            }

            // 3. 同步切换活动面板；旧页面立即退出文档流，杜绝双层快照闪叠。
            document.querySelectorAll('.view-panel').forEach(panel => {
                const isTarget = panel.id === 'view-' + viewName;
                panel.classList.toggle('active', isTarget);
            });

            // 4. 关闭移动端/窄屏抽屉
            AppShell.closeDrawer();

            // 5. 更新 URL Hash（无刷新且支持浏览器前进后退）
            if (window.location.hash !== '#' + viewName) {
                window.history.replaceState(null, '', '#' + viewName);
            }

            // 6. 视图激活时的专属生命周期钩子
            return onViewActivated(viewName, params);
        };

        // 先完成路由和内容更新，再只动画新页面的内容层；固定工具栏不参与 transform。
        const ready = commitNavigation();
        if (isStartup || previousView === viewName) return;

        activePanelAnimations.forEach(animation => {
            try { animation.cancel(); } catch (e) {}
        });
        activePanelAnimations = [];
        const request = ++viewMotionRequest;
        if (ready) {
            ready.then(loaded => {
                if (loaded && request === viewMotionRequest) animateNavigation(viewName, params, direction, motionDirection);
            });
        } else {
            animateNavigation(viewName, params, direction, motionDirection);
        }
    };

    function animateNavigation(viewName, params, direction, motionDirection) {
        const reduceMotion = prefersReducedMotion();
        const panel = document.getElementById('view-' + viewName);
        if (!panel || reduceMotion) return;

        let targets;
        if (viewName === 'home') {
            targets = [
                panel.querySelector('#homeContinueCard'),
                ...panel.querySelectorAll('.win-card-grid .win-action-card')
            ].filter(Boolean);
        } else if (viewName === 'practice') {
            targets = [
                panel.querySelector('.top-zone'),
                panel.querySelector('#questionsContainer'),
                panel.querySelector('#notePanel')
            ].filter(Boolean);
        } else if (viewName === 'yuketang') {
            const yuketangRoot = panel.querySelector('.yk-app');
            targets = yuketangRoot ? Array.from(yuketangRoot.children) : [];
        } else {
            const contentRoot = panel.firstElementChild;
            targets = contentRoot ? Array.from(contentRoot.children) : Array.from(panel.children);
        }

        const visibleTargets = targets.filter(target => {
            const style = window.getComputedStyle(target);
            return style.position !== 'fixed' && style.display !== 'none' &&
                style.visibility !== 'hidden' && target.getClientRects().length > 0;
        }).map(target => ({ target, rect: target.getBoundingClientRect() }));
        visibleTargets.sort((left, right) => {
            const rowDelta = left.rect.top - right.rect.top;
            return Math.abs(rowDelta) > 12 ? rowDelta : left.rect.left - right.rect.left;
        });

        const isBack = direction === 'back';
        const distance = motionDirection === 'left' ? 52 : -52;
        const duration = params && params.source === 'sidebar' ? 274 : (isBack ? 242 : 258);
        const frames = buildSpringFrames(distance);

        let currentRowTop = null;
        let rowIndex = -1;
        let columnIndex = 0;
        visibleTargets.slice(0, 8).forEach(({ target, rect: { top } }) => {
            if (currentRowTop === null || Math.abs(top - currentRowTop) > 16) {
                currentRowTop = top;
                rowIndex++;
                columnIndex = 0;
            } else {
                columnIndex++;
            }

            if (typeof target.animate !== 'function') return;
            // The first row starts immediately. The last group settles within 330ms.
            const delay = Math.min(rowIndex * 22 + columnIndex * 8, 56);
            const animation = target.animate(frames, {
                duration,
                delay,
                easing: 'linear',
                fill: 'both'
            });
            activePanelAnimations.push(animation);
            animation.finished.catch(function () {}).finally(function () {
                if (activePanelAnimations.includes(animation)) {
                    try { animation.cancel(); } catch (e) {}
                    activePanelAnimations = activePanelAnimations.filter(item => item !== animation);
                }
            });
        });

        [document.getElementById('shellTitle'), document.getElementById('shellSubtitle')]
            .filter(Boolean)
            .forEach((target, index) => {
                if (typeof target.animate !== 'function') return;
                const titleDistance = motionDirection === 'left' ? 20 : -20;
                const animation = target.animate(buildSpringFrames(titleDistance, {
                    steps: 24,
                    stiffness: 185,
                    damping: 16
                }), {
                    duration: isBack ? 188 : 208,
                    delay: index * 16,
                    easing: 'linear',
                    fill: 'both'
                });
                activePanelAnimations.push(animation);
                animation.finished.catch(function () {}).finally(function () {
                    if (activePanelAnimations.includes(animation)) {
                        try { animation.cancel(); } catch (e) {}
                        activePanelAnimations = activePanelAnimations.filter(item => item !== animation);
                    }
                });
            });
    }

    /**
     * 原生导航胶囊：后退
     */
    AppShell.goBack = function () {
        if (navHistoryIndex > 0) {
            navHistoryIndex--;
            isNavigatingHistory = true;
            AppShell.navigate(navHistory[navHistoryIndex], {
                direction: 'back',
                motionDirection: 'left',
                source: 'history'
            });
            isNavigatingHistory = false;
            updateNavCapsuleState();
        }
    };

    /**
     * 原生导航胶囊：前进
     */
    AppShell.goForward = function () {
        if (navHistoryIndex < navHistory.length - 1) {
            navHistoryIndex++;
            isNavigatingHistory = true;
            AppShell.navigate(navHistory[navHistoryIndex], {
                direction: 'forward',
                motionDirection: 'right',
                source: 'history'
            });
            isNavigatingHistory = false;
            updateNavCapsuleState();
        }
    };

    /**
     * 获取当前激活视图名
     */
    AppShell.getCurrentView = function () {
        return currentActiveView;
    };

    /**
     * 精准同步侧边栏宽度 CSS 变量 --sidebar-w，保证底部悬浮岛水平绝对居中
     */
    AppShell.syncSidebarWidth = function () {
        const sidebar = document.getElementById('appSidebar');
        let width = 0;
        if (sidebar) {
            const style = window.getComputedStyle(sidebar);
            if (style.display !== 'none' && style.visibility !== 'hidden' && style.position !== 'fixed') {
                if (sidebar.classList.contains('collapsed')) {
                    width = 56;
                } else if (window.innerWidth < 900) {
                    width = 0;
                } else if (window.innerWidth < 1200 && !sidebar.classList.contains('manually-expanded')) {
                    width = 56;
                } else {
                    width = 224;
                }
            }
        }
        const px = width + 'px';
        document.documentElement.style.setProperty('--sidebar-w', px);
        document.body.style.setProperty('--sidebar-w', px);
        const shell = document.getElementById('appShell') || document.querySelector('.app-shell');
        if (shell) {
            shell.style.setProperty('--sidebar-w', px);
            shell.classList.toggle('sidebar-collapsed', width === 56);
        }
        return width;
    };

    /**
     * 切换侧栏折叠状态 (224px <-> 56px)
     */
    AppShell.toggleSidebar = function () {
        const sidebar = document.getElementById('appSidebar');
        if (!sidebar) return;
        const isCollapsed = sidebar.classList.toggle('collapsed');
        sidebar.classList.toggle('manually-expanded', !isCollapsed);
        localStorage.setItem('shell_sidebar_collapsed', isCollapsed ? '1' : '0');
        const header = sidebar.querySelector('.sidebar-header');
        if (header) {
            header.title = isCollapsed ? '点击展开侧边栏' : '';
        }
        AppShell.syncSidebarWidth();
    };

    /**
     * 展开/收起移动端遮罩抽屉
     */
    AppShell.toggleDrawer = function (forceState) {
        const sidebar = document.getElementById('appSidebar');
        const overlay = document.getElementById('drawerOverlay');
        if (!sidebar) return;
        const open = typeof forceState === 'boolean' ? forceState : !sidebar.classList.contains('drawer-open');
        sidebar.classList.toggle('drawer-open', open);
        if (overlay) overlay.classList.toggle('active', open);
    };

    AppShell.closeDrawer = function () {
        AppShell.toggleDrawer(false);
    };

    function loadCourseAsset(element) {
        return new Promise((resolve, reject) => {
            element.addEventListener('load', resolve, { once: true });
            element.addEventListener('error', () => {
                element.remove();
                reject(new Error('课程控制台资源加载失败'));
            }, { once: true });
            document.head.append(element);
        });
    }

    async function openCourseConsole() {
        const panel = document.getElementById('embeddedCourse');
        const loading = document.getElementById('courseLoading');
        if (panel.hidden) {
            loading.textContent = '正在打开课程控制台…';
            try {
                courseAssets ??= (async () => {
                    if (!document.getElementById('embeddedCourseStyles')) {
                        const link = document.createElement('link');
                        link.id = 'embeddedCourseStyles';
                        link.rel = 'stylesheet';
                        link.href = '/static/css/yuketang.css?v=2.0';
                        await loadCourseAsset(link);
                    }
                    const script = document.createElement('script');
                    script.src = '/static/js/yuketang.js?v=2.7.1';
                    await loadCourseAsset(script);
                })();
                await courseAssets;
                panel.hidden = false;
                loading.hidden = true;
            } catch (error) {
                courseAssets = null;
                loading.textContent = '课程控制台加载失败，请点侧栏重试。';
                return false;
            }
        }
        if (currentActiveView === 'yuketang') window.setCourseConsoleActive(true);
        return true;
    }

    function stopHomeCourseRefresh() {
        clearTimeout(homeCourseTimer);
        homeCourseRequest?.abort();
        homeCourseRequest = null;
    }

    async function updateHomeCourse() {
        stopHomeCourseRefresh();
        const request = new AbortController();
        homeCourseRequest = request;
        try {
            const response = await fetch('/api/yuketang/status?summary=1', { signal: request.signal });
            if (!response.ok) return;
            const snap = await response.json();
            if (homeCourseRequest !== request || currentActiveView !== 'home') return;
            const stages = { ready: '待启动', running: '执行中', stopped: '已暂停', finished: '已完成', error: '执行异常' };
            const label = snap.state === 'running' && snap.stop_requested ? '正在暂停' : stages[snap.state];
            const total = snap.stats.total;
            const done = snap.stats.done + snap.stats.skipped + snap.stats.failed;
            document.getElementById('homeCourseAction').textContent = snap.state === 'idle' ? '配置课程' : '查看当前课程';
            document.getElementById('homeCourseDetail').textContent = snap.state === 'idle' ? '尚未分析课程' :
                snap.state === 'analyzing' ? `分析中 · 已发现 ${snap.discovered} 项` :
                total ? `${label} · 已处理 ${done} / ${total} 项` : label;
        } catch (error) {
            // 保留最近一次成功读取的摘要。
        } finally {
            if (homeCourseRequest === request) {
                homeCourseRequest = null;
                homeCourseTimer = setTimeout(updateHomeCourse, 8000);
            }
        }
    }

    /** 视图激活联动处理 */
    function onViewActivated(viewName, params) {
        try {
            // 如果不在练习视图，隐藏题库全屏弹层避免遮挡
            if (viewName !== 'practice') {
                hideBankSelectScreen();
            }

            if (viewName === 'banks') {
                if (typeof loadBankList === 'function') loadBankList();
            } else if (viewName === 'practice') {
                const state = (window.getAppState && window.getAppState()) || {};
                const hasBank = !!(state.currentBankName && state.allQuestions && state.allQuestions.length > 0);
                if (!hasBank) {
                    if (typeof showBankSelectScreen === 'function') showBankSelectScreen();
                } else {
                    hideBankSelectScreen();
                    updateTabsUI();
                    if (params?.source === 'bank-load') return;
                    if (state.practiceQuestions && state.practiceQuestions.length > 0) {
                        if (typeof renderCurrentQuestion === 'function') renderCurrentQuestion();
                    } else if (typeof startPractice === 'function') {
                        startPractice({ promptOnComplete: params?.source !== 'startup' });
                    }
                }
            } else if (viewName === 'review') {
                const state = (window.getAppState && window.getAppState()) || {};
                const hasBank = !!(state.currentBankName && state.allQuestions && state.allQuestions.length > 0);
                if (!hasBank) {
                    if (typeof showBankSelectScreen === 'function') showBankSelectScreen();
                } else {
                    if (typeof switchSection === 'function') switchSection('__wrong__');
                }
            } else if (viewName === 'stats') {
                if (typeof updateStats === 'function') updateStats();
            } else if (viewName === 'yuketang') {
                if (document.getElementById('embeddedCourse').hidden) return openCourseConsole();
                window.setCourseConsoleActive(true);
            } else if (viewName === 'home') {
                if (typeof updateStats === 'function') updateStats();
                updateHomeCourse();
            }
        } catch (err) {
            console.error('[AppShell] onViewActivated error for ' + viewName + ':', err);
        }
    }

    /**
     * 初始化外壳事件与路由
     */
    AppShell.init = function () {
        // ---- 桌面模式检测 (pywebview) ----
        if (window.pywebview) {
            document.body.classList.add('desktop-mode');
            document.documentElement.classList.add('desktop-mode');
        }

        // 绑定侧栏导航点击
        document.querySelectorAll('.sidebar-item[data-view]').forEach(item => {
            item.addEventListener('click', function (e) {
                e.preventDefault();
                const target = this.getAttribute('data-view');
                AppShell.navigate(target, {
                    motionDirection: 'left',
                    source: 'sidebar'
                });
            });
        });

        // 折叠状态下点击顶栏 header 可直接展开
        const sidebarHeader = document.querySelector('.sidebar-header');
        if (sidebarHeader) {
            sidebarHeader.addEventListener('click', function (e) {
                const sidebar = document.getElementById('appSidebar');
                if (sidebar && sidebar.classList.contains('collapsed')) {
                    AppShell.toggleSidebar();
                }
            });
        }

        // 恢复侧栏折叠偏好或 URL 参数指定
        const urlParams = new URLSearchParams(window.location.search);
        const forceCollapsed = urlParams.get('collapsed');
        const savedCollapsed = localStorage.getItem('shell_sidebar_collapsed');
        if (forceCollapsed === '1' || (forceCollapsed !== '0' && savedCollapsed === '1')) {
            const sidebar = document.getElementById('appSidebar');
            if (sidebar) {
                sidebar.classList.add('collapsed');
                if (sidebarHeader) sidebarHeader.title = '点击展开侧边栏';
            }
        }
        AppShell.syncSidebarWidth();
        window.addEventListener('resize', AppShell.syncSidebarWidth);
        const sidebarEl = document.getElementById('appSidebar');
        if (sidebarEl) {
            sidebarEl.addEventListener('transitionend', function (event) {
                if (event.target !== sidebarEl ||
                        (event.propertyName !== 'width' && event.propertyName !== 'transform')) return;
                moveSidebarGlider(sidebarEl.querySelector('.sidebar-item.active[data-view]'), false);
            });
        }
        if (sidebarEl && window.ResizeObserver) {
            try {
                const ro = new ResizeObserver(() => { AppShell.syncSidebarWidth(); });
                ro.observe(sidebarEl);
            } catch (e) {}
        }

        if (urlParams.get('open_details') === '1') {
            const details = document.querySelector('.run-params');
            if (details) details.open = true;
        }

        if (urlParams.get('test_wrong') === '1') {
            hideBankSelectScreen();
            const gw = document.getElementById('groupWrongFilters');
            if (gw) gw.style.display = 'inline-flex';
            const gr = document.getElementById('groupWrongReview');
            if (gr) gr.style.display = 'inline-flex';
            const bb = document.getElementById('bottomBar');
            if (bb) bb.classList.add('has-wrong-filters');
        }

        if (urlParams.get('load_sample') === '1') {
            hideBankSelectScreen();
            if (typeof selectBank === 'function') selectBank('示例题库.json');
        }

        // 监听浏览器前进/后退 hash 变化
        window.addEventListener('hashchange', function () {
            const hashView = (window.location.hash || '').replace('#', '').trim();
            if (hashView && VIEW_CONFIG[hashView]) {
                AppShell.navigate(hashView);
            }
        });

        // 初始路由解析：支持 Hash 与 Pathname
        let initialView = 'home';
        const path = window.location.pathname;
        const hash = (window.location.hash || '').replace('#', '').trim();

        if (hash && VIEW_CONFIG[hash]) {
            initialView = hash;
        } else if (path === '/quiz') {
            initialView = 'practice';
        } else if (path === '/yuketang') {
            initialView = 'yuketang';
        }

        // 键盘快捷键支持：Alt+Left 后退，Alt+Right 前进，Alt+B 展开/收起侧边栏
        window.addEventListener('keydown', function (e) {
            if (e.altKey && e.key === 'ArrowLeft') {
                e.preventDefault();
                AppShell.goBack();
            } else if (e.altKey && e.key === 'ArrowRight') {
                e.preventDefault();
                AppShell.goForward();
            } else if (e.altKey && (e.key === 'b' || e.key === 'B')) {
                e.preventDefault();
                AppShell.toggleSidebar();
            }
        });

        // 顶栏双击最大化/还原
        const topbar = document.querySelector('.topbar');
        if (topbar) {
            topbar.addEventListener('dblclick', function (e) {
                if (!e.target.closest('button, a, input, select, .win-nav-capsule')) {
                    window.desktopToggleMaximize();
                }
            });
        }

        AppShell.navigate(initialView, { source: 'startup' });
    };
})();
