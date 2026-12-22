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

  function applyPostLayout() {
    const header = document.getElementById('page-header');
    const info = document.getElementById('post-info');
    const content = document.getElementById('content-inner');
    if (!header || !info || !content) return;

    if (!info.classList.contains('post-heading')) {
      const article = document.getElementById('article-container');
      const titleEl = info.querySelector('.post-title');
      const title = titleEl ? titleEl.textContent.trim() : '';
      const cover = getCoverImage(header);

      info.classList.add('post-heading');
      content.parentNode.insertBefore(info, content);
      header.classList.add('post-header-collapsed');
      document.body.classList.add('post-layout');
      addLeadFigure(article, cover, title);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyPostLayout);
  } else {
    applyPostLayout();
  }
  document.addEventListener('pjax:complete', applyPostLayout);
})();
