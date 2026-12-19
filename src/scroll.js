// Scroll experience: progress bar, staggered reveals, hero parallax, count-up numbers, eased anchor scrolling.
(() => {
  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // ---------- 1. Scroll progress bar + hero parallax (one rAF-throttled handler) ----------
  const bar = document.createElement('div');
  bar.className = 'scroll-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.append(bar);
  const hero = document.querySelector('#home');
  let ticking = false;
  let lastP = -1;
  let lastH = -1;
  let sweep = () => {};

  function onScroll() {
    ticking = false;
    sweep();
    const max = root.scrollHeight - window.innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    if (Math.abs(p - lastP) > 0.0005) {
      bar.style.transform = `scaleX(${p.toFixed(4)})`;
      lastP = p;
    }
    if (hero && !reduced) {
      const h = Math.min(1, Math.max(0, window.scrollY / Math.max(1, hero.offsetHeight)));
      if (Math.abs(h - lastH) > 0.002) {
        root.style.setProperty('--hero-out', h.toFixed(3));
        lastH = h;
      }
    }
  }
  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(onScroll);
    }
  }, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  onScroll();

  // ---------- 2. Eased anchor scrolling ----------
  let raf = 0;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  ['wheel', 'touchstart', 'keydown', 'mousedown'].forEach((ev) => window.addEventListener(ev, stop, { passive: true }));

  function scrollToY(target) {
    stop();
    const maxY = root.scrollHeight - window.innerHeight;
    const y = Math.min(Math.max(0, target), maxY);
    const from = window.scrollY;
    const dist = y - from;
    if (Math.abs(dist) < 2) return;
    if (reduced) {
      window.scrollTo({ top: y, behavior: 'instant' });
      return;
    }
    const duration = Math.min(1200, Math.max(500, Math.abs(dist) * 0.42));
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      window.scrollTo({ top: from + dist * ease(t), behavior: 'instant' });
      raf = t < 1 ? requestAnimationFrame(step) : 0;
    };
    raf = requestAnimationFrame(step);
  }

  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const top = e.target.closest('#back-to-top');
    if (top) {
      e.preventDefault();
      scrollToY(0);
      return;
    }
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.target === '_blank') return;
    const id = decodeURIComponent(a.getAttribute('href').slice(1));
    const el = id ? document.getElementById(id) : null;
    if (!el) return;
    e.preventDefault();
    const offset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    scrollToY(id === 'home' ? 0 : el.getBoundingClientRect().top + window.scrollY - offset + 1);
    try { history.pushState(null, '', '#' + id); } catch {}
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.focus({ preventScroll: true });
  });

  // ---------- 3. Staggered reveals ----------
  if (!('IntersectionObserver' in window) || reduced) return;

  const GROUPS = '.about-grid,.skills-grid,.projects-grid,.tech-grid,.jersey-grid,.art-grid,.timeline,.project-metrics,.topics';
  const ITEMS = [
    '.section-head', '.panel', '.timeline-item', '.project', '.jersey-card', '.art-card',
    '.contact-box', '.tech', '.project-metrics span',
  ].join(',');
  const SCALE = '.project,.jersey-card,.art-card,.contact-box,.panel.meta-learning';

  const items = $$(ITEMS).filter((el) => !el.closest('#boot-screen') && !el.closest('.terminal'));
  root.classList.add('js-reveal');

  items.forEach((el) => {
    const group = el.parentElement && el.parentElement.closest(GROUPS);
    let index = 0;
    if (group) {
      const siblings = items.filter((x) => x.parentElement && x.parentElement.closest(GROUPS) === group);
      index = Math.min(siblings.indexOf(el), 7);
      // stagger only within a row's worth of items, so late rows don't wait long
      const perRow = el.classList.contains('tech') ? 6 : 3;
      index %= perRow;
    }
    el.style.setProperty('--d', `${index * 80}ms`);
    el.classList.add('reveal');
    if (el.matches(SCALE)) el.classList.add('reveal-scale');
  });

  // Done animating: hand control back to the element's own hover/transition styles.
  const settle = (el) => {
    const delay = parseFloat(el.style.getPropertyValue('--d')) || 0;
    setTimeout(() => {
      el.classList.remove('reveal', 'reveal-scale', 'in');
      el.style.removeProperty('--d');
    }, delay + 950);
  };

  const counters = new WeakSet();
  function countUp(el) {
    if (counters.has(el)) return;
    counters.add(el);
    const m = el.textContent.trim().match(/^(\d+)(\D*)$/);
    if (!m) return;
    const end = Number(m[1]);
    const pad = m[1].length;
    const suffix = m[2];
    const dur = 1100;
    const t0 = performance.now();
    el.setAttribute('aria-label', el.textContent.trim());
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const v = Math.round(end * (1 - Math.pow(1 - t, 3)));
      el.textContent = String(v).padStart(pad, '0') + suffix;
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  const pending = new Set(items);
  let io;
  function show(el, instant) {
    if (!pending.has(el)) return;
    pending.delete(el);
    io.unobserve(el);
    if (instant) {
      // Scrolled past without ever being seen: show it without animating.
      el.classList.remove('reveal', 'reveal-scale');
      el.style.removeProperty('--d');
      $$('.project-metrics strong', el).forEach((n) => counters.add(n));
      return;
    }
    el.classList.add('in');
    $$('.project-metrics strong', el).forEach(countUp);
    if (el.matches('.project-metrics span')) countUp(el.querySelector('strong'));
    settle(el);
  }
  io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) show(entry.target, false);
        else if (entry.boundingClientRect.top < 0) show(entry.target, true);
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -8% 0px' }
  );
  items.forEach((el) => io.observe(el));
  // Fast jumps (End key, scrollbar drag, anchors) can skip items entirely; reveal anything left behind.
  sweep = () => {
    if (!pending.size) return;
    pending.forEach((el) => {
      if (el.getBoundingClientRect().bottom < 0) show(el, true);
    });
  };
  sweep();
})();
