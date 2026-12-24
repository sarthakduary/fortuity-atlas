'use strict';

(() => {
  const motion = document.getElementById('motion');
  const about = document.getElementById('about');
  const dialog = document.querySelector('dialog');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const previews = new Map();
  const visible = new Set();
  let paused = reduced.matches;
  let frame = 0;
  let last = 0;
  let time = 0;

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const delta = now - last;
    if (delta < 1000 / 24) return;
    last = now;
    time += Math.min(delta, 100) / 1000;
    for (const preview of visible) {
      preview.x += (preview.targetX - preview.x) * .13;
      preview.y += (preview.targetY - preview.y) * .13;
      preview.draw(time, preview.x, preview.y);
    }
  }

  function schedule() {
    if (paused || document.hidden || dialog.open || !visible.size) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function setPaused(value) {
    paused = value;
    const label = paused ? 'Play motion' : 'Pause motion';
    motion.classList.toggle('paused', paused);
    motion.setAttribute('aria-label', label);
    motion.querySelector('span').textContent = label;
    schedule();
  }

  about.addEventListener('click', () => {
    dialog.showModal();
    schedule();
  });
  dialog.addEventListener('close', schedule);
  about.hidden = false;
  motion.addEventListener('click', () => setPaused(!paused));
  reduced.addEventListener('change', () => setPaused(reduced.matches));
  document.addEventListener('visibilitychange', schedule);
  setPaused(paused);

  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const preview = previews.get(entry.target);
      if (entry.isIntersecting) visible.add(preview);
      else visible.delete(preview);
    }
    schedule();
  });

  const sizes = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      const { width, height } = contentRect;
      if (!width || !height) continue;
      const density = Math.min(devicePixelRatio, 1.75, 860 / width);
      target.width = Math.round(width * density);
      target.height = Math.round(height * density);
      const preview = previews.get(target);
      preview.draw(time, preview.x, preview.y);
    }
  });

  // The atlas scripts supply the same renderers used by their full-size figures.
  window.registerAtlasPreview = (canvas, draw) => {
    const preview = { draw, x: 0, y: 0, targetX: 0, targetY: 0 };
    previews.set(canvas, preview);
    sizes.observe(canvas);
    visibility.observe(canvas);
    const link = canvas.closest('a');
    link.addEventListener('pointermove', event => {
      if (event.pointerType === 'touch' || paused) return;
      const bounds = link.getBoundingClientRect();
      preview.targetX = (event.clientX - bounds.left) / bounds.width - .5;
      preview.targetY = (event.clientY - bounds.top) / bounds.height - .5;
    });
    link.addEventListener('pointerleave', () => {
      preview.targetX = 0;
      preview.targetY = 0;
    });
    motion.hidden = false;
  };
})();
