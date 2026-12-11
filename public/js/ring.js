/* ============================================================================
   3D Photo Showroom ring: plain JavaScript, no libraries.
   mountShowroom(element, photos, { speed, resumeDelay })
   ========================================================================== */
export function mountShowroom(root, photos, options) {
  const opt = Object.assign({ speed: 14, resumeDelay: 2500 }, options || {});
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const n = photos.length;
  if (!n) return { destroy() {} };
  const step = 360 / n;

  root.classList.add('sr');
  root.innerHTML =
    '<div class="sr-stage" aria-roledescription="carousel" aria-label="Photo showroom">' +
      '<div class="sr-floor"></div><div class="sr-ring"></div>' +
    '</div>' +
    '<div class="sr-controls">' +
      '<button type="button" class="sr-arrow" data-dir="-1" aria-label="Previous photo">&#8249;</button>' +
      '<div class="sr-meta"><div class="sr-label" aria-live="polite"></div><div class="sr-dots" role="tablist"></div></div>' +
      '<button type="button" class="sr-arrow" data-dir="1" aria-label="Next photo">&#8250;</button>' +
    '</div>';

  const stage = root.querySelector('.sr-stage');
  const ring = root.querySelector('.sr-ring');
  const label = root.querySelector('.sr-label');
  const dotsWrap = root.querySelector('.sr-dots');

  // ---------- build cards (front face + back face + floor reflection)
  const cards = photos.map((p, i) => {
    const card = document.createElement('div');
    card.className = 'sr-card';
    card.dataset.i = i;
    card.innerHTML =
      '<div class="sr-face sr-front">' +
        '<div class="sr-tilt"><img draggable="false" alt=""><span class="sr-shine"></span></div>' +
        '<img class="sr-reflect" draggable="false" alt="" aria-hidden="true">' +
      '</div>' +
      '<div class="sr-face sr-back"><img draggable="false" alt="" aria-hidden="true"></div>';
    card.querySelectorAll('img').forEach(img => { img.src = p.src; img.loading = i < 3 ? 'eager' : 'lazy'; });
    card.querySelector('.sr-tilt img').alt = p.label || ('Photo ' + (i + 1));
    ring.appendChild(card);
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'sr-dot';
    dot.setAttribute('aria-label', 'Show ' + (p.label || 'photo ' + (i + 1)));
    dot.addEventListener('click', () => goTo(i));
    dotsWrap.appendChild(dot);
    return card;
  });
  const dots = Array.from(dotsWrap.children);

  // ---------- lightbox (attached to body so page layout never clips it)
  const box = document.createElement('div');
  box.className = 'sr-lightbox';
  box.hidden = true;
  box.innerHTML = '<img alt=""><span class="sr-lb-label"></span>';
  document.body.appendChild(box);
  const boxImg = box.querySelector('img');
  const openBox = i => {
    boxImg.src = photos[i].src; boxImg.alt = photos[i].label || '';
    box.querySelector('.sr-lb-label').textContent = photos[i].label || '';
    box.hidden = false;
    requestAnimationFrame(() => box.classList.add('open'));
  };
  const closeBox = () => { box.classList.remove('open'); setTimeout(() => { box.hidden = true; }, 250); lastInteract = performance.now(); };
  box.addEventListener('click', closeBox);
  const onKey = e => {
    if (e.key === 'Escape' && !box.hidden) closeBox();
    if (!box.hidden) return;
    if (document.activeElement && root.contains(document.activeElement)) {
      if (e.key === 'ArrowRight') goTo(front + 1);
      if (e.key === 'ArrowLeft') goTo(front - 1);
    }
  };
  document.addEventListener('keydown', onKey);

  // ---------- sizes
  let radius = 300, cardW = 260;
  function layout() {
    const w = stage.clientWidth || 600;
    cardW = Math.max(118, Math.min(300, w * (n <= 4 ? 0.38 : n <= 6 ? 0.33 : 0.28)));
    radius = Math.max(cardW * 1.1, (cardW / 2) / Math.tan(Math.PI / n) + cardW * 0.18);
    // keep the whole ring inside the stage
    while (2 * radius * 0.78 + cardW > w * 1.08 && cardW > 118) {
      cardW -= 6;
      radius = Math.max(cardW * 1.1, (cardW / 2) / Math.tan(Math.PI / n) + cardW * 0.18);
    }
    const cardH = cardW * 1.28;
    root.style.setProperty('--sr-w', cardW + 'px');
    root.style.setProperty('--sr-h', cardH + 'px');
    stage.style.height = Math.round(cardH * 1.62) + 'px';
    stage.style.perspective = Math.round(radius * 3.6) + 'px';
    cards.forEach((c, i) => { c.style.transform = 'rotateY(' + (i * step) + 'deg) translateZ(' + radius + 'px)'; });
  }

  // ---------- motion state
  let angle = 0, vel = 0, autoVel = 0, target = null;
  let dragging = false, lastInteract = -1e9, front = -1, visible = true, raf = 0, last = performance.now();
  const norm = a => { a = ((a + 180) % 360 + 360) % 360 - 180; return a; };
  const nearestTarget = t => { while (t - angle > 180) t -= 360; while (t - angle < -180) t += 360; return t; };
  function goTo(i) {
    i = ((i % n) + n) % n;
    target = nearestTarget(-i * step);
    vel = 0; lastInteract = performance.now();
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    if (!visible || document.hidden) return;
    if (!box.hidden) lastInteract = now;

    if (dragging) {
      // angle set by the pointer
    } else if (target !== null) {
      angle += (target - angle) * Math.min(1, dt * 6.5);
      if (Math.abs(target - angle) < 0.05) { angle = target; target = null; }
      autoVel = 0;
    } else if (Math.abs(vel) > 2) {
      angle += vel * dt;
      vel *= Math.pow(0.03, dt);              // inertia after a flick
      autoVel = 0;
    } else if (now - lastInteract > opt.resumeDelay) {
      const want = opt.speed * (reduceMotion ? 0.3 : 1);
      autoVel += (want - autoVel) * Math.min(1, dt * 1.2);   // ease back into the spin
      angle -= autoVel * dt;
    }

    ring.style.transform = 'translateZ(' + (-radius) + 'px) rotateY(' + angle + 'deg)';

    let best = 0, bestAbs = 999;
    for (let i = 0; i < n; i++) {
      const a = norm(i * step + angle);
      const facing = Math.cos(a * Math.PI / 180);                  // 1 = front, -1 = back
      const light = 0.22 + 0.78 * Math.pow((facing + 1) / 2, 2.4);
      cards[i].style.setProperty('--sr-light', light.toFixed(3));
      if (Math.abs(a) < bestAbs) { bestAbs = Math.abs(a); best = i; }
    }
    if (best !== front) {
      if (front >= 0) { cards[front].classList.remove('is-front'); resetTilt(cards[front]); }
      front = best;
      cards[front].classList.add('is-front');
      label.textContent = photos[front].label || '';
      dots.forEach((d, i) => { d.classList.toggle('on', i === front); d.setAttribute('aria-selected', i === front); });
    }
  }

  // ---------- tilt + shine on the front card
  function resetTilt(card) {
    const t = card.querySelector('.sr-tilt');
    t.style.transform = '';
    card.style.removeProperty('--sr-mx'); card.style.removeProperty('--sr-my');
  }
  function onHover(e) {
    if (dragging || front < 0 || e.pointerType === 'touch') return;
    const card = cards[front];
    const r = card.querySelector('.sr-tilt').getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < -0.3 || x > 1.3 || y < -0.3 || y > 1.3) { resetTilt(card); return; }
    const cx = Math.max(0, Math.min(1, x)), cy = Math.max(0, Math.min(1, y));
    card.querySelector('.sr-tilt').style.transform = 'rotateX(' + ((0.5 - cy) * 12).toFixed(2) + 'deg) rotateY(' + ((cx - 0.5) * 14).toFixed(2) + 'deg)';
    card.style.setProperty('--sr-mx', (cx * 100).toFixed(1) + '%');
    card.style.setProperty('--sr-my', (cy * 100).toFixed(1) + '%');
  }

  // ---------- drag to spin
  let downX = 0, downAngle = 0, moved = 0, downCard = null, lastX = 0, lastT = 0, pid = null;
  function onDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; target = null; vel = 0; autoVel = 0;
    downX = lastX = e.clientX; lastT = performance.now(); downAngle = angle; moved = 0;
    downCard = e.target.closest('.sr-card');
    pid = e.pointerId;
    try { stage.setPointerCapture(pid); } catch (err) {}
    stage.classList.add('grabbing');
    if (front >= 0) resetTilt(cards[front]);
  }
  function onMove(e) {
    if (!dragging) { onHover(e); return; }
    const dx = e.clientX - downX;
    moved = Math.max(moved, Math.abs(dx));
    angle = downAngle + dx * (180 / (Math.PI * radius)) * 1.1;
    const now = performance.now(), dtm = Math.max(1, now - lastT);
    const inst = ((e.clientX - lastX) * (180 / (Math.PI * radius)) * 1.1) / (dtm / 1000);
    vel = vel * 0.6 + inst * 0.4;
    lastX = e.clientX; lastT = now;
  }
  function onUp() {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove('grabbing');
    try { stage.releasePointerCapture(pid); } catch (err) {}
    lastInteract = performance.now();
    if (moved < 6) {                       // it was a click / tap
      vel = 0;
      if (downCard) {
        const i = +downCard.dataset.i;
        if (i === front) openBox(i); else goTo(i);
      }
    }
  }
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('pointerleave', () => { if (!dragging && front >= 0) resetTilt(cards[front]); });
  root.querySelectorAll('.sr-arrow').forEach(b => b.addEventListener('click', () => goTo(front + (+b.dataset.dir))));

  // ---------- start / pause when off-screen
  layout();
  const ro = new ResizeObserver(layout); ro.observe(stage);
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = performance.now(); });
  io.observe(root);
  raf = requestAnimationFrame(frame);

  return {
    next: () => goTo(front + 1),
    prev: () => goTo(front - 1),
    goTo,
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      document.removeEventListener('keydown', onKey);
      box.remove();
    }
  };
}
