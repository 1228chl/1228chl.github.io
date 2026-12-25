(function () {
  'use strict';

  var CANVAS_ID = 'bg-particles';
  var PALETTES = {
    light: { rgb: '255, 248, 222', dotAlpha: 0.74 },
    dark: { rgb: '192, 214, 255', dotAlpha: 0.7 }
  };
  var motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var frameInterval = 1000 / 30;
  var lastFrame = 0;
  var lastDraw = 0;
  var article = false;

  var canvas = document.getElementById(CANVAS_ID);
  if (canvas) return;

  canvas = document.createElement('canvas');
  canvas.id = CANVAS_ID;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:-1;pointer-events:none;';
  document.body.appendChild(canvas);

  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  var width = 0;
  var height = 0;
  var dpr = 1;
  var particles = [];
  var mouse = { x: -9999, y: -9999 };
  var rafId = 0;

  function currentPalette() {
    return document.documentElement.dataset.theme === 'dark' ? PALETTES.dark : PALETTES.light;
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    // 4K 和高像素密度显示器也只绘制最多约 400 万个像素。
    dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4000000 / (width * height)));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function createParticles() {
    var count = Math.min(150, Math.max(36, Math.round(width * height / 21000)));
    particles = [];
    for (var i = 0; i < count; i += 1) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 16,
        vy: (Math.random() - 0.5) * 16,
        phase: Math.random() * Math.PI * 2,
        r: (1 + Math.random() * 1.15) * Math.max(1, width / 2300)
      });
    }
  }

  function draw(now) {
    rafId = window.requestAnimationFrame(draw);
    var elapsed = now - lastFrame;
    if (elapsed < frameInterval - 0.5) return;
    lastFrame = now - Math.max(0, elapsed - frameInterval) % frameInterval;
    var dt = Math.min(now - lastDraw, 64) / 1000;
    lastDraw = now;
    var palette = currentPalette();
    var night = palette === PALETTES.dark;
    var density = (article ? 0.55 : 1) * (night ? 1 : 0.65);
    var radius = Math.min(280, Math.max(165, width / 10));
    var nearby = [];
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = 'rgb(' + palette.rgb + ')';

    for (var i = 0; i < particles.length; i += 1) {
      var p = particles[i];
      p.x = (p.x + p.vx * dt + width) % width;
      p.y = (p.y + p.vy * dt + height) % height;
      if (i >= particles.length * density) continue;

      ctx.globalAlpha = palette.dotAlpha * (article ? 0.48 : 1) *
        (0.75 + 0.25 * Math.sin(p.phase + now * 0.001));
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();

      // 仅在夜空指针附近找邻居，不在整幅画布上两两比较。
      if (!night || Math.abs(mouse.x - p.x) > radius) continue;
      var weight = 1 - Math.hypot(mouse.x - p.x, mouse.y - p.y) / radius;
      if (weight > 0) nearby.push({ x: p.x, y: p.y, weight: weight });
    }

    ctx.strokeStyle = 'rgb(' + palette.rgb + ')';
    ctx.lineWidth = Math.max(1, width / 2500);
    for (var a = 0; a < nearby.length; a += 1) {
      var star = nearby[a];
      for (var b = a + 1; b < nearby.length; b += 1) {
        var other = nearby[b];
        var link = 1 - Math.hypot(star.x - other.x, star.y - other.y) / radius;
        if (link <= 0) continue;
        ctx.globalAlpha = link * Math.min(star.weight, other.weight) * (article ? 0.32 : 0.88);
        ctx.beginPath();
        ctx.moveTo(star.x, star.y);
        ctx.lineTo(other.x, other.y);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function sync() {
    var disabled = motion.matches || innerWidth <= 768 || document.body.classList.contains('read-mode');
    article = !!document.getElementById('article-container');
    canvas.hidden = disabled;
    if (disabled || document.hidden) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
      return;
    }
    if (width !== innerWidth || height !== innerHeight) {
      resize();
      createParticles();
    }
    if (!rafId) {
      lastDraw = lastFrame = performance.now();
      rafId = window.requestAnimationFrame(draw);
    }
  }

  function leave() {
    mouse.x = mouse.y = -9999;
  }

  // 只在鼠标移动时更新目标位置。由合成层插值，停止操作后缓慢回中。
  var sky = document.getElementById('web_bg');
  var returnTimer;
  function moveSky(x, y) {
    if (!sky) return;
    sky.style.setProperty('--sky-x', x);
    sky.style.setProperty('--sky-y', y);
    canvas.style.translate = (x * 16) + 'px ' + (y * 16) + 'px';
  }

  function centerSky() {
    clearTimeout(returnTimer);
    moveSky(0, 0);
    leave();
  }

  window.addEventListener('pointermove', function (event) {
    if (event.pointerType !== 'mouse' || canvas.hidden) return;
    var speed = article ? 0.4 : 1;
    var x = (event.clientX * 2 / width - 1) * speed;
    var y = (event.clientY * 2 / height - 1) * speed;
    moveSky(x, y);
    clearTimeout(returnTimer);
    returnTimer = setTimeout(centerSky, 1400);
    if (event.target.closest('#content-inner, #footer')) return leave();
    mouse.x = event.clientX - x * 16;
    mouse.y = event.clientY - y * 16;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', centerSky);
  window.addEventListener('blur', centerSky);
  window.addEventListener('scroll', centerSky, { passive: true });
  document.addEventListener('pjax:send', centerSky);
  motion.addEventListener('change', centerSky);
  window.addEventListener('resize', sync, { passive: true });
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('pjax:complete', sync);
  motion.addEventListener('change', sync);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  sync();
})();
