(function () {
  'use strict';

  var CANVAS_ID = 'bg-particles';
  var PALETTES = {
    light: { rgb: '255, 250, 240', lineAlpha: 0.55, dotAlpha: 0.82 },
    dark: { rgb: '186, 210, 255', lineAlpha: 0.42, dotAlpha: 0.85 }
  };
  var LINK_DIST = 120;
  var MOUSE_DIST = 160;

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (window.innerWidth <= 768) return;

  var canvas = document.getElementById(CANVAS_ID);
  if (canvas) return;

  canvas = document.createElement('canvas');
  canvas.id = CANVAS_ID;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:-1;pointer-events:none;';
  document.body.appendChild(canvas);

  var ctx = canvas.getContext('2d');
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
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function createParticles() {
    var count = 99;
    particles = [];
    for (var i = 0; i < count; i += 1) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        r: 1 + Math.random() * 1.3
      });
    }
  }

  function draw() {
    var palette = currentPalette();
    ctx.clearRect(0, 0, width, height);

    for (var i = 0; i < particles.length; i += 1) {
      var p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0 || p.x > width) p.vx = -p.vx;
      if (p.y < 0 || p.y > height) p.vy = -p.vy;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + palette.rgb + ', ' + palette.dotAlpha + ')';
      ctx.fill();

      for (var j = i + 1; j < particles.length; j += 1) {
        var q = particles[j];
        var dx = p.x - q.x;
        var dy = p.y - q.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < LINK_DIST) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = 'rgba(' + palette.rgb + ', ' + ((1 - dist / LINK_DIST) * palette.lineAlpha).toFixed(3) + ')';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      var mdx = p.x - mouse.x;
      var mdy = p.y - mouse.y;
      var mdist = Math.sqrt(mdx * mdx + mdy * mdy);
      if (mdist < MOUSE_DIST) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(mouse.x, mouse.y);
        ctx.strokeStyle = 'rgba(' + palette.rgb + ', ' + ((1 - mdist / MOUSE_DIST) * palette.lineAlpha).toFixed(3) + ')';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    rafId = window.requestAnimationFrame(draw);
  }

  function reset() {
    if (rafId) window.cancelAnimationFrame(rafId);
    resize();
    createParticles();
    rafId = window.requestAnimationFrame(draw);
  }

  window.addEventListener('resize', function () {
    var nextWidth = window.innerWidth;
    if (nextWidth <= 768) {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      canvas.style.display = 'none';
      return;
    }
    canvas.style.display = 'block';
    resize();
    createParticles();
    if (!rafId) rafId = window.requestAnimationFrame(draw);
  }, { passive: true });

  window.addEventListener('mousemove', function (event) {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  }, { passive: true });
  window.addEventListener('mouseout', function () {
    mouse.x = -9999;
    mouse.y = -9999;
  }, { passive: true });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!rafId && canvas.style.display !== 'none') {
      rafId = window.requestAnimationFrame(draw);
    }
  });

  reset();
})();
