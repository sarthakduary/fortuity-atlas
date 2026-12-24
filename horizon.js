'use strict';

(() => {
  const preview = document.currentScript.dataset.preview;
  const canvas = preview ? document.getElementById(preview) : document.querySelector('.model canvas');
  const model = canvas.parentElement;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Match the viewing angle, scale and orientation of the ray-traced still.
  const cosInclination = 0.13;
  const sinInclination = Math.sqrt(1 - cosInclination ** 2);
  const shadowRadius = 3 * Math.sqrt(3);
  const roll = -0.217;
  const turn = 2 * Math.PI;
  const samples = 512;
  const angleStep = Math.PI / 256;

  // Trace rays from the observer in Schwarzschild coordinates (G = M = c = 1).
  // For each viewing angle, record the impact parameter where the ray crosses
  // each orbit. This lets the far side of a rotating ring arc over the shadow.
  function projectOrbits(rings) {
    const step = 0.02;
    const previous = new Float32Array(257).fill(0.5);
    const nextRing = new Uint16Array(previous.length);
    for (let impact = 0.1; impact < 27; impact += step) {
      let u = 0;
      let speed = 1 / impact;
      for (let i = 1; i < previous.length; i++) {
        if (u < 0.5 && u >= 0) {
          speed += angleStep * 0.5 * u * (3 * u - 1);
          u += angleStep * speed;
          speed += angleStep * 0.5 * u * (3 * u - 1);
        }
        const last = previous[i];
        // Each successive ray crosses the plane farther from the centre.
        while (nextRing[i] < rings.length && u < 1 / rings[nextRing[i]].radius) {
          const ring = rings[nextRing[i]++];
          const target = 1 / ring.radius;
          ring.impact[i] = impact - step * (target - u) / (last - u);
        }
        previous[i] = u;
      }
    }
    for (const ring of rings) {
      for (let i = 0; i < samples; i++) {
        const angle = turn * i / samples;
        const x = Math.cos(angle);
        const y = Math.sin(angle) * cosInclination;
        const z = Math.sin(angle) * sinInclination;
        const index = Math.acos(z) / angleStep;
        const j = Math.floor(index);
        const impact = ring.impact[j] + (index - j) * (ring.impact[j + 1] - ring.impact[j]);
        const scale = impact / (shadowRadius * Math.hypot(x, y));
        ring.x[i] = x * scale;
        ring.y[i] = y * scale;
      }
    }
  }

  function buildStreams() {
    const rings = Array.from({ length: 108 }, (_, i) => ({
      radius: 5.3 + 18 * ((i + 1) / 108) ** 1.55,
      impact: new Float32Array(257),
      x: new Float32Array(samples),
      y: new Float32Array(samples)
    }));
    projectOrbits(rings);
    return rings.flatMap(ring => {
      const speed = 0.46 * (7 / ring.radius) ** 1.5;
      const intensity = Math.min(1, (10 / ring.radius) ** 2.5);
      return Array.from({ length: 12 }, (_, i) => ({
        ring,
        speed: speed * (0.88 + Math.random() * 0.24),
        phase: Math.random() * turn,
        length: 0.006 + Math.random() ** 3 * 0.18,
        width: (0.4 + Math.random() ** 2 * 1.2) * (i === 0 ? 2 : 1),
        intensity: intensity * (0.22 + Math.random() * 0.74),
        glint: i === 0
      }));
    });
  }

  const glow = document.createElement('canvas');
  glow.width = glow.height = 48;
  const light = glow.getContext('2d');
  const halo = light.createRadialGradient(24, 24, 0, 24, 24, 24);
  halo.addColorStop(0, '#fffde9');
  halo.addColorStop(0.13, '#ffe2b3c9');
  halo.addColorStop(0.38, '#ffbb654a');
  halo.addColorStop(1, '#ffb05400');
  light.fillStyle = halo;
  light.fillRect(0, 0, 48, 48);

  let streams;
  function drawStreams(time) {
    if (!streams) streams = buildStreams();
    const size = canvas.width * 0.14;
    ctx.setTransform(1, 0, 0, 1, canvas.width / 2, canvas.height / 2);
    ctx.clearRect(-canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
    ctx.rotate(roll);
    ctx.scale(size, size);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#ffdfaf';
    ctx.lineCap = 'round';
    for (const stream of streams) {
      const { ring, speed, phase, length, intensity, width, glint } = stream;
      const angle = phase - time * speed;
      const opacity = intensity * (0.54 + 0.46 * Math.sin(phase * 29 + time * speed * 4));
      if (opacity < 0.025) continue;
      const segments = Math.ceil(length * 65);
      ctx.globalAlpha = opacity * 0.82;
      ctx.lineWidth = width / 185;
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const index = (angle + length * i / segments) * samples / turn;
        const start = Math.floor(index);
        const a = start & (samples - 1);
        const b = (a + 1) % samples;
        const x = ring.x[a] + (ring.x[b] - ring.x[a]) * (index - start);
        const y = ring.y[a] + (ring.y[b] - ring.y[a]) * (index - start);
        if (i === 0 && glint) {
          const radius = width * 0.056;
          ctx.drawImage(glow, x - radius, y - radius, 2 * radius, 2 * radius);
        }
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function drawFrame(elapsed, tilt) {
    const bank = Math.sin(elapsed * 0.24) * 1.8 + tilt;
    const zoom = 1.01 - 0.01 * Math.cos(elapsed * 0.31);
    model.style.transform = 'translate(-50%, -50%) rotate(' + bank + 'deg) scale(' + zoom + ')';
    drawStreams(elapsed);
  }

  if (preview) {
    window.registerAtlasPreview(canvas, (time, x, y) => drawFrame(time, y * 10 - x * 3));
    return;
  }

  const button = document.getElementById('motion');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;
  let visible = false;
  let frame = 0;
  let elapsed = 0;
  let previousTime = 0;
  let tilt = 0;
  let targetTilt = 0;

  function animate(now) {
    frame = requestAnimationFrame(animate);
    const delta = now - previousTime;
    if (delta < 1000 / 32) return;
    previousTime = now;
    elapsed += Math.min(delta, 75) / 1000;
    tilt += (targetTilt - tilt) * 0.09;
    drawFrame(elapsed, tilt);
  }

  function syncPlayback() {
    button.classList.toggle('paused', paused);
    button.title = paused ? 'Play animation' : 'Pause animation';
    button.setAttribute('aria-label', button.title);
    if (paused || !visible || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else if (!frame) {
      previousTime = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }

  new ResizeObserver(() => {
    const width = Math.round(model.clientWidth * Math.min(devicePixelRatio, 2));
    canvas.width = Math.min(width, 2000);
    canvas.height = Math.round(canvas.width * 0.6);
    if (streams) drawStreams(elapsed);
  }).observe(model);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  }).observe(model);
  document.addEventListener('visibilitychange', syncPlayback);
  reduced.addEventListener('change', () => {
    paused = reduced.matches;
    syncPlayback();
  });
  model.addEventListener('pointermove', event => {
    if (paused) return;
    const bounds = model.getBoundingClientRect();
    targetTilt = ((event.clientY - bounds.top) / bounds.height - 0.5) * 13;
  });
  model.addEventListener('pointerleave', () => { targetTilt = 0; });
  button.addEventListener('click', () => {
    paused = !paused;
    syncPlayback();
  });
  syncPlayback();
  button.hidden = false;
})();
