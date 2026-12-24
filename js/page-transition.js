'use strict';

/**
 * 过场动画：点击处圆形展开 / 返回时圆形缩回（View Transitions API）。
 *
 * 站点使用 PJAX，所有切页最终都会调用 window.pjax.loadUrl(href, options)。
 * 这里包装 loadUrl，把 DOM 替换过程放进 document.startViewTransition 的异步回调，
 * 由浏览器自动拍旧页 / 新页快照，再用 clip-path: circle() 做圆形裁剪（样式见 custom.css）。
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

  if (typeof document.startViewTransition !== 'function') return;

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
  let active = false;

  // 只记录坐标，不拦截点击，链接筛选仍由 pjax 自己处理
  document.addEventListener('click', event => {
    if (event.button > 0) return;
    lastClick = { x: event.clientX, y: event.clientY, t: performance.now() };
  }, true);

  function patch(pjax) {
    const originalLoadUrl = pjax.loadUrl.bind(pjax);

    pjax.loadUrl = function (href, options) {
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (active || reducedMotion) return originalLoadUrl(href, options);

      const isPopState = !!(options && options.history === false);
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
      origin.x = Math.min(Math.max(origin.x, 0), innerWidth);
      origin.y = Math.min(Math.max(origin.y, 0), innerHeight);

      const root = document.documentElement;
      root.classList.remove('vt-forward', 'vt-back');
      root.classList.add(isBack ? 'vt-back' : 'vt-forward', 'vt-active');
      root.style.setProperty('--vt-x', `${origin.x}px`);
      root.style.setProperty('--vt-y', `${origin.y}px`);
      root.style.setProperty('--vt-r', `${circleRadius(origin.x, origin.y)}px`);

      const cleanup = () => {
        active = false;
        root.classList.remove('vt-forward', 'vt-back', 'vt-active');
        root.style.removeProperty('--vt-x');
        root.style.removeProperty('--vt-y');
        root.style.removeProperty('--vt-r');
      };

      active = true;
      const transition = document.startViewTransition(() => new Promise(resolve => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          document.removeEventListener('pjax:complete', done);
          document.removeEventListener('pjax:error', done);
          resolve();
        };
        document.addEventListener('pjax:complete', done);
        document.addEventListener('pjax:error', done);
        setTimeout(done, 6000);
        originalLoadUrl(href, options);
      }));

      // 页面在后台、已有进行中的过渡等情况会被浏览器跳过并拒绝 ready / finished，吞掉即可
      if (transition.ready) transition.ready.catch(() => {});
      transition.finished.catch(() => {}).finally(cleanup);
    };
  }

  // 黑白模式切换：拦截 #darkmode 点击，把主题切换放进 View Transition，
  // 从按钮位置圆形展开新主题（旧主题作为毛玻璃遮罩），避免整页颜色硬切。
  let themeTransitioning = false;
  let replayingThemeClick = false;

  document.addEventListener('click', event => {
    if (replayingThemeClick || themeTransitioning) return;
    if (event.button > 0) return;
    const button = event.target && event.target.closest ? event.target.closest('#darkmode') : null;
    if (!button) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const rect = button.getBoundingClientRect();
    const x = event.clientX || Math.round(rect.left + rect.width / 2);
    const y = event.clientY || Math.round(rect.top + rect.height / 2);

    const root = document.documentElement;
    root.classList.remove('theme-vt');
    root.classList.add('theme-vt');
    root.style.setProperty('--vt-x', `${x}px`);
    root.style.setProperty('--vt-y', `${y}px`);
    root.style.setProperty('--vt-r', `${circleRadius(x, y)}px`);

    const cleanup = () => {
      themeTransitioning = false;
      root.classList.remove('theme-vt');
      root.style.removeProperty('--vt-x');
      root.style.removeProperty('--vt-y');
      root.style.removeProperty('--vt-r');
    };

    themeTransitioning = true;
    const transition = document.startViewTransition(() => {
      replayingThemeClick = true;
      try {
        button.click();
      } finally {
        replayingThemeClick = false;
      }
    });

    if (transition.ready) transition.ready.catch(() => {});
    transition.finished.catch(() => {}).finally(cleanup);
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
