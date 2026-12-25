(function () {
  'use strict';

  function getCoverImage(header) {
    const inline = header.style.backgroundImage || '';
    const match = inline.match(/url\((["']?)(.+?)\1\)/);
    if (match && match[2] && !match[2].includes('hero-flight')) return match[2];
    const computed = window.getComputedStyle(header).backgroundImage || '';
    const fallback = computed.match(/url\((["']?)(.+?)\1\)/);
    if (fallback && fallback[2] && !fallback[2].includes('hero-flight')) return fallback[2];
    return '';
  }

  function addLeadFigure(article, src, title) {
    if (!article || !src || article.querySelector('.post-lead-figure')) return;
    const figure = document.createElement('figure');
    figure.className = 'post-lead-figure';

    const img = document.createElement('img');
    img.src = src;
    img.alt = title;
    img.loading = 'eager';
    img.decoding = 'async';
    const media = document.createElement('div');
    media.className = 'post-lead-media';
    media.appendChild(img);
    figure.appendChild(media);
    article.insertBefore(figure, article.firstChild);
  }

  // 文章页返回按钮：插入右下角悬浮按钮列（#rightside-config-show 首位），与「设置 / 回到顶部」
  // 同款同列、随滚动淡入（NexT 风格的 back-to-top 位置）。站内有上一页时等同浏览器后退
  // （走 PJAX popstate，触发圆形缩回过场）；直接打开文章（history.state 没有 PJAX 的 uid）时兜底回首页。
  function addBackButton() {
    const container = document.getElementById('rightside-config-show');
    if (!container || container.querySelector('#post-back')) return;

    const button = document.createElement('button');
    button.id = 'post-back';
    button.type = 'button';
    button.title = '返回上一页';
    button.setAttribute('aria-label', '返回上一页');
    button.innerHTML = '<i class="fas fa-arrow-left" aria-hidden="true"></i>';

    button.addEventListener('click', () => {
      // 只要当前会话有上一条历史就后退（主题的锚点自动更新会 replaceState 覆盖 history.state，
      // 不能再用 history.state.uid 判断）；直接打开文章（history.length === 1 或无 state）时兜底回首页
      if (history.state && history.length > 1) {
        history.back();
        return;
      }
      const home = document.querySelector('#blog-info a');
      const href = home ? home.getAttribute('href') || '/' : '/';
      if (window.pjax && typeof window.pjax.loadUrl === 'function') {
        window.pjax.loadUrl(href, { backward: true });
      } else {
        window.location.href = href;
      }
    });

    container.insertBefore(button, container.firstChild);
  }

  function removeBackButton() {
    document.querySelectorAll('#post-back').forEach(el => el.remove());
  }

  function applyPostLayout() {
    const header = document.getElementById('page-header');
    const info = document.getElementById('post-info');
    const content = document.getElementById('content-inner');
    if (!header || !info || !content) {
      document.body.classList.remove('post-layout');
      removeBackButton();
      return;
    }

    if (!info.classList.contains('post-heading')) {
      const article = document.getElementById('article-container');
      const titleEl = info.querySelector('.post-title');
      const title = titleEl ? titleEl.textContent.trim() : '';
      const cover = getCoverImage(header);

      info.classList.add('post-heading');
      content.parentNode.insertBefore(info, content);
      header.classList.add('post-header-collapsed');
      document.body.classList.add('post-layout');
      addBackButton();
      addLeadFigure(article, cover, title);
    }
  }

  // 以最先经过导航的标题为准。仅布局变化时测量，滚动时只比较位置。
  let nav;
  let heading;
  let glassStart;

  function updateNav() {
    if (nav) nav.classList.toggle('nav-glass', window.scrollY > glassStart);
  }

  function measureNav() {
    if (!nav) return;
    const top = heading ? heading.getBoundingClientRect().top + window.scrollY : 0;
    glassStart = Math.max(0, top - nav.offsetHeight - 12);
    updateNav();
  }

  const observer = window.ResizeObserver && new ResizeObserver(measureNav);

  function applyLayout() {
    applyPostLayout();
    // PJAX 会替换整个 #body-wrap，包括固定导航和页头。
    if (observer) observer.disconnect();
    nav = document.querySelector('#page-header #nav');
    if (!nav) return;
    heading = document.querySelector('#site-info, #page-site-info, #post-info .post-title')
      || document.getElementById('content-inner');
    if (observer) {
      if (heading) observer.observe(heading);
      observer.observe(nav.parentElement);
    }
    measureNav();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyLayout);
  } else {
    applyLayout();
  }
  document.addEventListener('pjax:complete', applyLayout);
  // 内页页头的入场位移不会触发 ResizeObserver。
  document.addEventListener('animationend', event => {
    if (event.target.id === 'page-header') measureNav();
  });
  window.addEventListener('pageshow', measureNav);
  window.addEventListener('resize', measureNav);
  window.addEventListener('scroll', updateNav, { passive: true });
})();
