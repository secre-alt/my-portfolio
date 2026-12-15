// Interactive hero terminal: file tabs, window buttons, typed reveal, tilt and a small command line.
(() => {
  const term = document.querySelector('#term');
  if (!term) return;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const screen = $('#term-screen', term);
  const log = $('#term-log', term);
  const form = $('#term-form', term);
  const input = $('#term-input', term);
  const tabs = $$('.term-tab', term);
  const [btnReset, btnMin, btnMax] = $$('.dot-btn', term);

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const text = (n) => (n ? n.textContent.trim() : '');
  const clean = (s) => s.replace(/\s*[↗↘→]\s*$/, '').trim();

  // ---- Data comes from the page itself, so the terminal never disagrees with the site ----
  const projects = $$('#projects .project').map((node) => ({
    node,
    name: text($('h3', node)),
    slug: slug(text($('h3', node))),
    kind: text($('.eyebrow', node)).replace(/^\d+\s*\/\s*/, ''),
    tags: $$('.tag', node).map(text),
    links: $$('.project-links a', node).map((a) => ({ label: clean(text(a)), href: a.href })),
  }));
  const skills = $$('#skills .skill').map((n) => ({
    key: slug(text($('.num', n)).replace(/^\d+\s*\/\s*/, '')).replace(/-/g, '_'),
    items: $$('.tag', n).map(text),
  }));
  const contact = $$('#contact .contact-link').map((a) => {
    const d = $('div', a);
    return {
      label: text($('span', d)).toLowerCase(),
      value: [...d.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim(),
      href: a.href,
    };
  });

  // ---- File views (tabs) ----
  const profileHTML = screen.innerHTML;
  const L = (inner, cls = '') => `<div class="${cls}">${inner}</div>`;
  const q = (s) => `<span class="str">"${esc(s)}"</span>`;
  const link = (href, t) =>
    `<a class="tl" href="${esc(href)}"${/^https?:/.test(href) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(t)}</a>`;

  const files = {
    'profile.js': () => profileHTML,
    'skills.json': () =>
      [
        L('<span class="comment">// Technologies I work with.</span>'),
        L('{'),
        ...skills.map((s, i) => L(`&nbsp; ${q(s.key)}: [${s.items.map(q).join(', ')}]${i < skills.length - 1 ? ',' : ''}`)),
        L('}'),
      ].join(''),
    'projects.md': () =>
      projects
        .flatMap((p) => [
          L(`<span class="kw">##</span> <button type="button" class="tl" data-open="${esc(p.slug)}">${esc(p.name)}</button>`),
          L(`<span class="comment">${esc(p.kind)}</span>`),
          L(esc(p.tags.join(' · ')) || '&nbsp;'),
          L(p.links.map((l) => '→ ' + link(l.href, l.label)).join('&nbsp; ') || '&nbsp;'),
        ])
        .join(''),
    'contact.md': () =>
      [
        L('<span class="comment">// Say hello.</span>'),
        ...contact.map((c) => L(`<span class="kw">${esc(c.label)}</span>: ${link(c.href, c.value)}`)),
      ].join(''),
  };

  let token = 0;
  function reveal(animate) {
    const my = ++token;
    const lines = [...screen.children];
    const done = () => {
      if (my !== token) return;
      const last = screen.lastElementChild;
      if (last && !$('.cursor', last)) last.insertAdjacentHTML('beforeend', '<span class="cursor" aria-hidden="true">_</span>');
    };
    if (!animate || reduced.matches) return done();
    lines.forEach((l) => l.classList.add('ln'));
    lines.forEach((l, i) =>
      setTimeout(() => {
        if (my !== token) return;
        l.classList.add('on');
        if (i === lines.length - 1) done();
      }, 60 + i * 70)
    );
  }

  function setTab(name, animate = true) {
    tabs.forEach((t) => {
      const on = t.dataset.file === name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on) screen.setAttribute('aria-labelledby', t.id);
    });
    screen.innerHTML = files[name]();
    screen.scrollTop = 0;
    reveal(animate);
  }

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => setTab(t.dataset.file));
    t.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + step + tabs.length) % tabs.length;
      tabs[n].focus();
      setTab(tabs[n].dataset.file);
    });
  });

  // ---- Console output ----
  const MAX_LINES = 80;
  function print(parts = '', cls = '') {
    const d = document.createElement('div');
    d.className = 'cl' + (cls ? ' ' + cls : '');
    [].concat(parts).forEach((p) => {
      if (typeof p === 'string') {
        d.append(p);
      } else if (p.cmd) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'tl';
        b.dataset.cmd = p.cmd;
        b.textContent = p.t;
        d.append(b);
      } else if (p.href) {
        const a = document.createElement('a');
        a.className = 'tl';
        a.href = p.href;
        a.textContent = p.t;
        if (/^https?:/.test(p.href)) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        d.append(a);
      } else {
        const s = document.createElement('span');
        if (p.c) s.className = p.c;
        s.textContent = p.t;
        d.append(s);
      }
    });
    log.append(d);
    while (log.children.length > MAX_LINES) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  // ---- Commands ----
  function jumpTo(p) {
    p.node.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth', block: 'center' });
    p.node.classList.remove('flash');
    void p.node.offsetWidth;
    p.node.classList.add('flash');
    setTimeout(() => p.node.classList.remove('flash'), 1800);
  }

  const cmds = {
    help: {
      d: 'show this list',
      run() {
        print('Available commands:');
        Object.keys(cmds)
          .filter((k) => !cmds[k].hidden)
          .forEach((k) => print(['  ', { t: k, cmd: k }, ' '.repeat(Math.max(1, 11 - k.length)) + cmds[k].d]));
        print('Tip: press Tab to autocomplete, ↑ ↓ for history.');
      },
    },
    about: {
      d: 'who I am',
      run() {
        print({ c: 'str', t: text($('#about .about-text h3')) });
        print(text($('#about .about-text p')));
      },
    },
    skills: {
      d: 'tools and technologies',
      run() {
        skills.forEach((s) => print([{ c: 'kw', t: s.key }, ': ' + s.items.join(', ')]));
      },
    },
    projects: {
      d: 'selected work',
      run() {
        projects.forEach((p) => print(['  ', { t: p.slug, cmd: 'open ' + p.slug }, '  ' + p.kind]));
        print('Tip: open <name> jumps to its card.');
      },
    },
    open: {
      d: 'open <project> and jump to it',
      run(args) {
        const key = slug(args.join(' '));
        if (!key) {
          print('Usage: open <project>');
          return cmds.projects.run();
        }
        const p = projects.find((x) => x.slug === key) || projects.find((x) => x.slug.includes(key) || key.includes(x.slug));
        if (!p) return print(`No project matching "${args.join(' ')}". Try: ${projects.map((x) => x.slug).join(', ')}`, 'err');
        print(['Opening ', { c: 'str', t: p.name }, '…']);
        p.links.forEach((l) => print(['  → ', { t: l.label, href: l.href }]));
        jumpTo(p);
      },
    },
    contact: {
      d: 'ways to reach me',
      run() {
        contact.forEach((c) => print([{ c: 'kw', t: c.label }, ': ', { t: c.value, href: c.href }]));
      },
    },
    resume: {
      d: 'print or save my résumé',
      run() {
        print('Opening the print dialog. Choose "Save as PDF".');
        setTimeout(() => $('[data-print]')?.click(), 250);
      },
    },
    github: {
      d: 'my GitHub profile',
      run() {
        const g = contact.find((c) => c.label === 'github');
        if (g) print(['→ ', { t: g.href, href: g.href }]);
      },
    },
    theme: {
      d: 'switch dark / light',
      run() {
        $('#theme')?.click();
        print('Theme switched to ' + document.documentElement.dataset.theme + '.');
      },
    },
    ls: {
      d: 'list files',
      run() {
        const parts = [];
        Object.keys(files).forEach((f, i) => parts.push(i ? '  ' : '', { t: f, cmd: 'cat ' + f }));
        print(parts);
      },
    },
    cat: {
      d: 'cat <file> to open a tab',
      run(args) {
        const a = (args[0] || '').toLowerCase();
        const f = Object.keys(files).find((k) => k === a || k.split('.')[0] === a);
        if (!f) return print(`cat: ${args[0] || ''}: No such file. Try ls.`, 'err');
        setTab(f);
        print('Showing ' + f);
      },
    },
    clear: { d: 'clear the console', run() { log.textContent = ''; } },
    whoami: { d: 'a short answer', hidden: true, run() { print('eldren: developer, student, creative. Building with purpose.'); } },
    sudo: {
      d: '',
      hidden: true,
      run(args) {
        if (args.join(' ').toLowerCase() === 'hire eldren') print(['Permission granted. Start here: ', { t: 'contact', cmd: 'contact' }]);
        else print('eldren is not in the sudoers file. This incident will not be reported.');
      },
    },
    exit: { d: '', hidden: true, run() { toggleCollapse(true); } },
  };
  const has = (k) => Object.prototype.hasOwnProperty.call(cmds, k);

  const lev = (a, b) => {
    const m = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      let p = m[0];
      m[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const t = m[j];
        m[j] = Math.min(m[j] + 1, m[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1));
        p = t;
      }
    }
    return m[b.length];
  };
  function unknown(name) {
    const l = name.toLowerCase();
    const near = Object.keys(cmds)
      .filter((k) => !cmds[k].hidden)
      .map((k) => [k, lev(l, k)])
      .sort((a, b) => a[1] - b[1])[0];
    print(`command not found: ${name}`, 'err');
    print(near && near[1] <= 2 ? ['Did you mean ', { t: near[0], cmd: near[0] }, '?'] : ['Type ', { t: 'help', cmd: 'help' }, ' to see what I can do.']);
  }

  const hist = [];
  let hi = 0;
  function run(raw) {
    const line = raw.trim();
    if (!line) return;
    print([{ c: 'prompt', t: '> ' }, line], 'user');
    if (hist[hist.length - 1] !== line) hist.push(line);
    hi = hist.length;
    const [name, ...args] = line.split(/\s+/);
    if (term.classList.contains('collapsed') && name.toLowerCase() !== 'exit') toggleCollapse(false);
    if (has(name.toLowerCase())) cmds[name.toLowerCase()].run(args);
    else unknown(name);
  }

  function complete() {
    const parts = input.value.split(/\s+/);
    const last = parts.pop().toLowerCase();
    let pool;
    if (!parts.length) pool = Object.keys(cmds).filter((k) => !cmds[k].hidden);
    else if (parts[0].toLowerCase() === 'open') pool = projects.map((p) => p.slug);
    else if (parts[0].toLowerCase() === 'cat') pool = Object.keys(files);
    else return;
    const m = pool.filter((k) => k.startsWith(last));
    if (m.length === 1) {
      input.value = [...parts, m[0]].join(' ') + ' ';
    } else if (m.length > 1) {
      let pre = m[0];
      m.forEach((k) => { while (!k.startsWith(pre)) pre = pre.slice(0, -1); });
      if (pre.length > last.length) input.value = [...parts, pre].join(' ');
      print(m.join('  '));
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(input.value);
    input.value = '';
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && input.value.trim()) {
      e.preventDefault();
      complete();
    } else if (e.key === 'ArrowUp' && hist.length) {
      e.preventDefault();
      hi = Math.max(0, hi - 1);
      input.value = hist[hi];
    } else if (e.key === 'ArrowDown' && hist.length) {
      e.preventDefault();
      hi = Math.min(hist.length, hi + 1);
      input.value = hist[hi] || '';
    } else if (e.key === 'Escape') {
      input.blur();
    }
  });

  // Chips, clickable commands and project links inside tabs
  term.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cmd]');
    if (c && term.contains(c)) return run(c.dataset.cmd);
    const o = e.target.closest('[data-open]');
    if (o) run('open ' + o.dataset.open);
  });

  // ---- Window buttons ----
  function toggleCollapse(force) {
    const on = typeof force === 'boolean' ? force : !term.classList.contains('collapsed');
    term.classList.toggle('collapsed', on);
    btnMin.setAttribute('aria-expanded', String(!on));
    btnMin.setAttribute('aria-label', on ? 'Expand terminal' : 'Collapse terminal');
  }
  function welcome() {
    print(['Type ', { t: 'help', cmd: 'help' }, ' or tap a command below.']);
  }
  function reset() {
    term.classList.remove('max');
    btnMax.setAttribute('aria-pressed', 'false');
    toggleCollapse(false);
    log.textContent = '';
    hist.length = 0;
    hi = 0;
    input.value = '';
    setTab('profile.js');
    welcome();
  }
  btnMin.addEventListener('click', () => toggleCollapse());
  btnMax.addEventListener('click', () => {
    const on = term.classList.toggle('max');
    btnMax.setAttribute('aria-pressed', String(on));
    if (term.classList.contains('collapsed')) toggleCollapse(false);
  });
  btnReset.addEventListener('click', reset);

  // ---- Tilt toward the pointer (desktop, no reduced motion) ----
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reduced.matches) {
    const hero = $('#home');
    const clear = () => { term.style.removeProperty('--rx'); term.style.removeProperty('--ry'); };
    hero.addEventListener('pointermove', (e) => {
      if (window.innerWidth <= 720 || term.matches(':focus-within') || term.classList.contains('max')) return;
      const r = term.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) / window.innerWidth;
      const y = (e.clientY - (r.top + r.height / 2)) / window.innerHeight;
      term.style.setProperty('--ry', (x * 10).toFixed(2) + 'deg');
      term.style.setProperty('--rx', (-y * 8).toFixed(2) + 'deg');
    });
    hero.addEventListener('pointerleave', clear);
    term.addEventListener('focusin', clear);
  }

  setTab('profile.js');
  welcome();
})();
