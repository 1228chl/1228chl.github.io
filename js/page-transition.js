'use strict';

/**
 * 过场动画：点击处圆形展开 / 返回时圆形缩回（View Transitions API）。
 *
 * PJAX 0.2.8 的 loadUrl 负责发请求，handleResponse 在收到 HTML 之后同步换页。
 * 只在换页时截取快照，慢网等待期间保留旧页面和加载反馈。
 *
 * 退回机制：
 * - 浏览器不支持 startViewTransition 或开启「减少动态效果」时，不包装，沿用毛玻璃 preloader；
 * - popstate 来源（options.history === false）中 options.backward 为 true 时视为返回，圆形缩回。
 */
(() => {
  // 主题 anchor.auto_update 会用 replaceState 写 {url,title} 覆盖 history.state，把 PJAX 的 uid 丢掉；
  // 这里在覆盖时保留原 uid / scrollPos，保证返回时仍能判断方向（也更稳）。
  try {
    const originalReplaceState = history.replaceState.bind(history);
    history.replaceState = function (state, title, url) {
      const prev = history.state;
      if (prev && prev.uid != null && (!state || state.uid == null)) {
        state = Object.assign({}, state, { uid: prev.uid, scrollPos: prev.scrollPos });
      }
      return originalReplaceState(state, title, url);
    };
  } catch (err) {
    /* 某些环境下 history.replaceState 不可改写，忽略 */
  }

  const currentPath = () => location.pathname + location.search;

  const normalize = href => {
    try {
      const url = new URL(href, location.href);
      return url.origin === location.origin ? url.pathname + url.search : null;
    } catch (err) {
      return null;
    }
  };

  const toKey = path => `vt:to:${path}`;
  const fromKey = path => `vt:from:${path}`;

  const store = (key, value) => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      /* 隐私模式下 sessionStorage 不可用时忽略，退回屏幕中心 */
    }
  };

  const read = key => {
    try {
      const value = sessionStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    } catch (err) {
      return null;
    }
  };

  const viewportCenter = () => ({ x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2) });

  const circleRadius = (x, y) => Math.ceil(Math.hypot(
    Math.max(x, innerWidth - x),
    Math.max(y, innerHeight - y)
  ));

  let lastClick = null;
  let current = null;
  const root = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const patched = new WeakSet();

  // 首屏完成后低优先级预热另一套天空，避免在点击时等待下载。
  function warmSky() {
    if (navigator.connection && navigator.connection.saveData) return;
    const night = root.dataset.theme !== 'dark';
    const layers = [night ? 'sky/planet' : 'sky/sun'];
    if (motion.matches) layers.push(night ? 'sky/still-night' : 'sky/still-day');
    else if (night) layers.push('background/starry-night');
    else layers.push('background/sky-day', 'sky/clouds');
    for (const layer of layers) {
      const img = new Image();
      img.fetchPriority = 'low';
      img.src = '/img/' + layer + '.svg';
    }
  }
  window.addEventListener('load', warmSky, { once: true });
  if (typeof document.startViewTransition !== 'function') return;

  function interrupt() {
    if (!current) return;
    current.transition.skipTransition();
    current.cleanup();
  }

  function orbInHeader() {
    const header = document.querySelector('#page-header:is(.full_page, .not-home-page)');
    const sky = document.getElementById('web_bg');
    if (!header || !sky) return false;
    // 工具栏在滚动 56px 后才出现。以天体可见部分（含光线及浮动）判断是否仍在页头。
    const orb = getComputedStyle(sky, '::before');
    const lowerEdge = parseFloat(orb.top) + parseFloat(orb.width) * .25;
    return header.getBoundingClientRect().bottom > lowerEdge;
  }

  // 切页和明暗切换共享同一套坐标，过期回调不得清理后一次过场。
  function reveal(kind, origin, update) {
    interrupt();
    if (motion.matches || document.hidden) return update();
    const x = Math.min(Math.max(origin.x, 0), innerWidth);
    const y = Math.min(Math.max(origin.y, 0), innerHeight);
    if (kind !== 'theme-vt') {
      root.classList.add('vt-active');
      root.style.setProperty('--vt-old-top', -scrollY + 'px');
    } else if (orbInHeader()) {
      // 仅在页头独立捕获天体，滚入正文后让它留在卡片下方。
      root.classList.add('vt-orb');
    }
    root.classList.add(kind);
    root.style.setProperty('--vt-x', x + 'px');
    root.style.setProperty('--vt-y', y + 'px');
    root.style.setProperty('--vt-r', circleRadius(x, y) + 'px');

    const job = {
      cleanup() {
        if (current !== job) return;
        current = null;
        root.classList.remove(kind, 'vt-active', 'vt-orb');
        for (const name of ['--vt-x', '--vt-y', '--vt-r', '--vt-old-top', '--vt-new-top']) {
          root.style.removeProperty(name);
        }
      }
    };
    current = job;
    try {
      job.transition = document.startViewTransition(() => {
        update();
        if (current === job) {
          if (kind !== 'theme-vt') root.style.setProperty('--vt-new-top', -scrollY + 'px');
          job.scrollY = scrollY;
        }
      });
    } catch (err) {
      job.cleanup();
      return update();
    }
    job.transition.ready.catch(() => {});
    job.transition.finished.then(job.cleanup, job.cleanup);
  }

  motion.addEventListener('change', interrupt);
  window.addEventListener('scroll', () => {
    if (current && current.scrollY != null && current.scrollY !== scrollY) interrupt();
  }, { passive: true });
  // PJAX 在换页时会派发合成 resize，只有视口实际改变才需要中止裁剪。
  window.addEventListener('resize', event => {
    if (event.isTrusted) interrupt();
  }, { passive: true });

  // 只记录坐标，不拦截点击，链接筛选仍由 pjax 自己处理
  document.addEventListener('click', event => {
    if (event.button > 0) return;
    lastClick = { x: event.clientX, y: event.clientY, t: performance.now() };
  }, true);

  function patch(pjax) {
    if (patched.has(pjax) || typeof pjax.handleResponse !== 'function') return;
    patched.add(pjax);
    const originalLoadUrl = pjax.loadUrl.bind(pjax);
    const originalResponse = pjax.handleResponse.bind(pjax);
    // popstate 时 history.state 已是目的页，画面仍是来源页。先记住正在显示的条目。
    const positions = new Map();
    let displayedUid = history.state && history.state.uid;
    let pending;

    pjax.loadUrl = function (href, options) {
      interrupt();

      const isPopState = !!(options && options.history === false);
      if ('scrollRestoration' in history) {
        history.scrollRestoration = 'manual';
        if (displayedUid != null) {
          positions.set(displayedUid, [scrollX, scrollY]);
          if (positions.size > 60) positions.delete(positions.keys().next().value);
        }
        if (isPopState) {
          const uid = history.state && history.state.uid;
          // 让 PJAX 在替换正文后同步滚动，避免旧文章先跳到列表的位置。
          const scrollPos = positions.get(uid) || options.scrollPos || [0, 0];
          options = { ...options, scrollRestoration: true, scrollPos };
        }
      }
      // popstate 后退会带 options.backward；返回按钮无历史兜底回首页时也会传 { backward: true }
      const isBack = !!(options && options.backward);
      const targetPath = normalize(href);
      const freshClick = lastClick && performance.now() - lastClick.t < 1000;

      // 点击前进时记住来源页面与目标页面的点击坐标，供前进 / 返回取圆心
      if (!isPopState && freshClick) {
        const point = { x: lastClick.x, y: lastClick.y };
        if (targetPath) store(toKey(targetPath), point);
        store(fromKey(currentPath()), point);
      }

      let origin;
      if (isBack) {
        origin = (targetPath && read(fromKey(targetPath))) || viewportCenter();
      } else if (!isPopState && freshClick) {
        origin = { x: lastClick.x, y: lastClick.y };
      } else {
        origin = (targetPath && read(toKey(targetPath))) || viewportCenter();
      }
      lastClick = null;
      pending = { origin, isBack };
      root.classList.toggle('vt-pending', !motion.matches);
      try {
        return originalLoadUrl(href, options);
      } catch (err) {
        root.classList.remove('vt-pending');
        throw err;
      }

    };

    pjax.handleResponse = function (html, request, href, options) {
      if (request !== pjax.request) return;
      root.classList.remove('vt-pending');
      const target = pending;
      pending = null;
      // skipTransition 仍会执行更新回调。新请求已发出时，丢弃旧响应。
      const apply = () => {
        if (request !== pjax.request) return;
        originalResponse(html, request, href, options);
        displayedUid = history.state && history.state.uid;
      };
      // 传输层对超时和 HTTP 错误返回 null，PJAX 用 false 进入错误分支。
      if (typeof html !== 'string') return originalResponse(false, request, href, options);
      if (!target) return apply();
      reveal(target.isBack ? 'vt-back' : 'vt-forward', target.origin, apply);
    };
  }

  // 黑白模式切换：拦截 #darkmode 点击，把主题切换放进 View Transition，
  // 从按钮位置圆形展开新主题（旧主题作为毛玻璃遮罩），避免整页颜色硬切。
  let replayingThemeClick = false;

  document.addEventListener('click', event => {
    if (replayingThemeClick) return;
    if (event.button > 0) return;
    const button = event.target && event.target.closest ? event.target.closest('#darkmode') : null;
    if (!button) return;
    if (motion.matches) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const rect = button.getBoundingClientRect();
    const x = event.clientX || Math.round(rect.left + rect.width / 2);
    const y = event.clientY || Math.round(rect.top + rect.height / 2);

    reveal('theme-vt', { x, y }, () => {
      replayingThemeClick = true;
      try {
        // PJAX 可能已替换右侧按钮。
        (document.getElementById('darkmode') || button).click();
      } finally {
        replayingThemeClick = false;
      }
    });
  }, true);

  const tryPatch = () => {
    if (window.pjax && typeof window.pjax.loadUrl === 'function') {
      patch(window.pjax);
      return true;
    }
    return false;
  };

  if (tryPatch()) return;

  document.addEventListener('DOMContentLoaded', () => {
    if (!tryPatch()) setTimeout(tryPatch, 0);
  });
  window.addEventListener('load', () => { tryPatch(); });
})();
