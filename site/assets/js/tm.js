/* =========================================================================
   TriggerMotion behaviors module  (build: tm-spa)
   - One master switch: html.tm-active (kills Tier 0 CSS + Tier 1 JS together)
   - Per-instance init: every [data-tm-*] gets its OWN scoped trigger
   - Idempotent binding: data-tm-status guard (no double-bind), reset on disable
   - Reduced-motion: never inits when preferred; kills cleanly on toggle
   - No Lenis, no smooth-scroll lib. GSAP/ScrollTrigger run on native scroll.
   Exposes window.TM { enable, disable, toggle, state, forceOff, bindAll }.
   ========================================================================= */
(function () {
  'use strict';

  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mqCoarse = window.matchMedia('(pointer: coarse)');
  var supportsSDA = (window.CSS && CSS.supports && CSS.supports('animation-timeline: view()'));
  var HAS_GSAP = !!(window.gsap && window.ScrollTrigger);
  var HAS_LENIS = !!window.Lenis;
  var lenis = null, smoothWanted = false;

  // pinned sections refresh top-to-bottom so each pin-spacer is counted by later triggers
  var PIN_SEL = '[data-tm-stack],[data-tm-snap],[data-tm-htrack],[data-tm-fadetitle],[data-tm-flipgrid]';
  function pinIndex(el){ var all = [].slice.call(document.querySelectorAll(PIN_SEL)); var i = all.indexOf(el); return i < 0 ? 0 : i; }

  var enabled = false;
  var forcedOff = false;
  var instances = [];               // { engine, el, kill }
  var engines = {};                 // name -> { selector, init }

  function register(name, selector, init) { engines[name] = { selector: selector, init: init }; }

  /* ---- idempotent per-instance binding (binds root itself too: G-patch) ---- */
  function bindAll(root) {
    root = root || document;
    for (var name in engines) {
      if (!engines.hasOwnProperty(name)) continue;
      var eng = engines[name];
      var nodes = [];
      if (root.nodeType === 1 && root.matches && root.matches(eng.selector)) nodes.push(root);
      if (root.querySelectorAll) {
        var found = root.querySelectorAll(eng.selector);
        for (var i = 0; i < found.length; i++) nodes.push(found[i]);
      }
      for (var j = 0; j < nodes.length; j++) {
        var el = nodes[j];
        if (el.dataset.tmStatus === 'bound') continue;   // idempotency guard
        var kill;
        try { kill = eng.init(el); } catch (e) { kill = null; /* keep going */ }
        el.dataset.tmStatus = 'bound';
        instances.push({ engine: name, el: el, kill: (typeof kill === 'function' ? kill : function () {}) });
      }
    }
  }

  /* ======================= ENGINE REGISTRY ======================= */

  /* Tier 0 (CSS-driven). init only assigns the stagger index within its group
     and counts the instance -- the animation itself is pure CSS gated on
     html.tm-active, so there is no JS timeline to collide. */
  register('reveal', '[data-tm-reveal]', function (el) {
    var parent = el.parentNode;
    var sibs = parent ? parent.querySelectorAll(':scope > [data-tm-reveal]') : [el];
    for (var i = 0; i < sibs.length; i++) if (sibs[i] === el) { el.style.setProperty('--tm-i', i); break; }
    return function () { el.style.removeProperty('--tm-i'); };
  });

  register('parallax', '[data-tm-parallax]', function (el) {
    // CSS-driven; nothing to init beyond presence. Kept per-instance for parity.
    return function () {};
  });

  /* Tier 1 (GSAP). Each returns its own cleanup. Skewer: every instance builds
     its OWN timeline/trigger -> two of the same engine never weld together. */

  register('stack', '[data-tm-stack]', function (el) {
    if (!HAS_GSAP) { el.classList.add('tm-stack--static'); return function () { el.classList.remove('tm-stack--static'); }; }
    var vp = el.querySelector('[data-tm-stack-vp]') || el;
    var cards = [].slice.call(el.querySelectorAll('[data-tm-stack-card]'));
    var n = cards.length;
    // earlier cards sit ON TOP; each fades to reveal the next; the LAST card is
    // never touched, so it settles (the arrival rule) instead of receding.
    gsap.set(cards, { zIndex: function (i) { return n - i; }, autoAlpha: 1, scale: 1, yPercent: 0 });
    var tl = gsap.timeline({
      scrollTrigger: {
        trigger: el, start: 'top top',
        end: '+=' + (n * Math.round(window.innerHeight * 0.85)),
        pin: vp, scrub: true, invalidateOnRefresh: true, anticipatePin: 1,
        refreshPriority: 1000 - pinIndex(el)
      }
    });
    for (var i = 0; i < n - 1; i++) {
      tl.to(cards[i], { yPercent: -6, scale: 0.92, autoAlpha: 0, ease: 'none', duration: 1 }, i);
    }
    return function () {
      if (tl.scrollTrigger) tl.scrollTrigger.kill();
      tl.kill();
      gsap.set(cards, { clearProps: 'all' });
    };
  });

  register('snap', '[data-tm-snap]', function (el) {
    if (!HAS_GSAP) { el.classList.add('tm-snap--static'); return function () { el.classList.remove('tm-snap--static'); }; }
    var frames = [].slice.call(el.querySelectorAll('[data-tm-snap-frame]'));
    var dots = [].slice.call(el.querySelectorAll('[data-tm-snap-dot]'));
    var n = frames.length;
    gsap.set(frames, { autoAlpha: 0 }); gsap.set(frames[0], { autoAlpha: 1 });
    var tl = gsap.timeline({
      scrollTrigger: {
        trigger: el, start: 'top top', end: '+=' + (n * window.innerHeight),
        pin: (el.querySelector('[data-tm-snap-vp]') || el), scrub: true,
        snap: (n > 1 ? 1 / (n - 1) : false), invalidateOnRefresh: true,
        refreshPriority: 1000 - pinIndex(el),
        onUpdate: function (self) {
          var idx = Math.round(self.progress * (n - 1));
          for (var d = 0; d < dots.length; d++) dots[d].classList.toggle('on', d === idx);
        }
      }
    });
    for (var i = 1; i < n; i++) {
      tl.to(frames[i - 1], { autoAlpha: 0, ease: 'none', duration: 1 }, i - 1);
      tl.to(frames[i], { autoAlpha: 1, ease: 'none', duration: 1 }, i - 1);
    }
    return function () {
      if (tl.scrollTrigger) tl.scrollTrigger.kill();
      tl.kill();
      gsap.set(frames, { clearProps: 'all' });
      for (var d = 0; d < dots.length; d++) dots[d].classList.toggle('on', d === 0);
    };
  });

  register('trail', '[data-tm-trail]', function (el) {
    var imgs = [].slice.call(el.querySelectorAll('[data-tm-trail-img]'));
    if (!HAS_GSAP || mqCoarse.matches) {
      el.classList.add('tm-trail--static');
      return function () { el.classList.remove('tm-trail--static'); };
    }
    var idx = 0, last = { x: -999, y: -999 }, threshold = 88;
    // content safe-zones: never spawn a trail image over a [data-tm-trail-safe]
    // element (e.g. the CTA), so the trail can't obscure or fight a click.
    var safe = [].slice.call(el.querySelectorAll('[data-tm-trail-safe]'));
    var SAFE_PAD = 44;
    function inSafe(cx, cy){
      for (var s = 0; s < safe.length; s++) {
        var b = safe[s].getBoundingClientRect();
        if (cx >= b.left - SAFE_PAD && cx <= b.right + SAFE_PAD &&
            cy >= b.top  - SAFE_PAD && cy <= b.bottom + SAFE_PAD) return true;
      }
      return false;
    }
    function onMove(e) {
      if (inSafe(e.clientX, e.clientY)) return;
      var r = el.getBoundingClientRect();
      var x = e.clientX - r.left, y = e.clientY - r.top;
      if (Math.hypot(x - last.x, y - last.y) < threshold) return;
      last.x = x; last.y = y;
      var img = imgs[idx % imgs.length]; idx++;
      gsap.killTweensOf(img);
      gsap.set(img, { x: x, y: y, xPercent: -50, yPercent: -50, scale: 0.55, autoAlpha: 1, zIndex: 100 + idx });
      gsap.to(img, { scale: 1, duration: 0.42, ease: 'power2.out' });
      gsap.to(img, { autoAlpha: 0, duration: 0.6, delay: 0.5, ease: 'power1.in' });
    }
    el.addEventListener('pointermove', onMove);
    return function () {
      el.removeEventListener('pointermove', onMove);
      gsap.set(imgs, { clearProps: 'all', autoAlpha: 0 });
    };
  });

  register('magnetic', '[data-tm-magnetic]', function (el) {
    if (!HAS_GSAP || mqCoarse.matches) return function () {};
    var xTo = gsap.quickTo(el, 'x', { duration: 0.4, ease: 'power3' });
    var yTo = gsap.quickTo(el, 'y', { duration: 0.4, ease: 'power3' });
    var s = 0.42;
    function move(e) {
      var r = el.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * s);
      yTo((e.clientY - (r.top + r.height / 2)) * s);
    }
    function leave() { xTo(0); yTo(0); }
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return function () {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      gsap.set(el, { x: 0, y: 0 });
    };
  });

  register('hover', '[data-tm-hover]', function (el) {
    // wipe is pure CSS on :hover under html.tm-active; JS adds keyboard parity.
    function fin() { el.classList.add('is-open'); }
    function fout() { el.classList.remove('is-open'); }
    el.addEventListener('focusin', fin);
    el.addEventListener('focusout', fout);
    return function () {
      el.removeEventListener('focusin', fin);
      el.removeEventListener('focusout', fout);
      el.classList.remove('is-open');
    };
  });

  register('htrack', '[data-tm-htrack]', function (el) {
    var track = el.querySelector('[data-tm-htrack-inner]');
    if (!HAS_GSAP || !track) { el.classList.add('tm-htrack--static'); return function () { el.classList.remove('tm-htrack--static'); }; }
    var dist = function () { return Math.max(0, track.scrollWidth - el.offsetWidth); };
    var tl = gsap.timeline({
      scrollTrigger: {
        trigger: el, start: 'top top', end: function () { return '+=' + dist(); },
        pin: true, scrub: 0.3, invalidateOnRefresh: true, anticipatePin: 1,
        refreshPriority: 1000 - pinIndex(el)
      }
    });
    tl.to(track, { x: function () { return -dist(); }, ease: 'none' });
    return function () {
      if (tl.scrollTrigger) tl.scrollTrigger.kill();
      tl.kill();
      gsap.set(track, { clearProps: 'all' });
    };
  });

  register('splittext', '[data-tm-splittext]', function (el) {
    var original = (el.getAttribute('data-tm-text') || el.textContent).replace(/\s+/g, ' ').trim();
    el.setAttribute('aria-label', original);
    var tl = null, resizeT = null;
    function teardown() { if (tl) { if (tl.scrollTrigger) tl.scrollTrigger.kill(); tl.kill(); tl = null; } }
    function build() {
      teardown();
      var inner = document.createElement('span');
      inner.setAttribute('aria-hidden', 'true'); inner.style.display = 'block';
      el.textContent = '';
      el.appendChild(inner);
      var words = original.split(' ');
      var wordSpans = words.map(function (w) {
        var sp = document.createElement('span'); sp.className = 'tm-st-word'; sp.textContent = w;
        inner.appendChild(sp); inner.appendChild(document.createTextNode(' ')); return sp;
      });
      var lines = [], cur = [], top = null;
      wordSpans.forEach(function (sp) {
        var t = sp.offsetTop;
        if (top === null || Math.abs(t - top) > 3) { if (cur.length) lines.push(cur); cur = []; top = t; }
        cur.push(sp);
      });
      if (cur.length) lines.push(cur);
      inner.textContent = '';
      var lineInners = lines.map(function (group) {
        var line = document.createElement('span'); line.className = 'tm-st-line';
        var li = document.createElement('span'); li.className = 'tm-st-lineinner';
        group.forEach(function (sp) { li.appendChild(sp); li.appendChild(document.createTextNode(' ')); });
        line.appendChild(li); inner.appendChild(line); return li;
      });
      if (HAS_GSAP && lineInners.length) {
        tl = gsap.timeline({ scrollTrigger: { trigger: el, start: 'top 85%' } });
        tl.from(lineInners, { yPercent: 120, duration: 0.9, ease: 'power3.out', stagger: 0.12 });
      }
    }
    function onResize() { clearTimeout(resizeT); resizeT = setTimeout(function () { build(); if (HAS_GSAP) ScrollTrigger.refresh(); }, 180); }
    build();
    window.addEventListener('resize', onResize);
    return function () {
      window.removeEventListener('resize', onResize); clearTimeout(resizeT); teardown();
      el.textContent = original; el.removeAttribute('aria-label');
    };
  });

register('marquee', '[data-tm-marquee]', function (el) {
    if (!HAS_GSAP) return function () {};
    var inner = el.firstElementChild; if (!inner) return function () {};
    var original = inner.innerHTML;
    inner.innerHTML = original + original;               // duplicate for a seamless loop
    var speed = parseFloat(el.getAttribute('data-tm-marquee') || 26);
    var tw = gsap.to(inner, { xPercent: -50, duration: speed, ease: 'none', repeat: -1 });
    return function () { tw.kill(); inner.innerHTML = original; gsap.set(inner, { clearProps: 'all' }); };
  });

  register('count', '[data-tm-count]', function (el) {
    var end = parseFloat(el.getAttribute('data-tm-count') || 0);
    var suf = el.getAttribute('data-suffix') || '', pre = el.getAttribute('data-prefix') || '';
    if (!HAS_GSAP) { el.textContent = pre + end + suf; return function () {}; }
    var o = { v: 0 };
    var tw = gsap.to(o, { v: end, duration: 1.6, ease: 'power2.out',
      scrollTrigger: { trigger: el, start: 'top 88%', once: true },
      onUpdate: function () { el.textContent = pre + Math.round(o.v) + suf; } });
    return function () { if (tw.scrollTrigger) tw.scrollTrigger.kill(); tw.kill(); el.textContent = pre + end + suf; };
  });

  register('spotlight', '[data-tm-spotlight]', function (el) {
    if (mqCoarse.matches) return function () {};
    function move(e) { var r = el.getBoundingClientRect(); el.style.setProperty('--tm-mx', (e.clientX - r.left) + 'px'); el.style.setProperty('--tm-my', (e.clientY - r.top) + 'px'); }
    el.addEventListener('pointermove', move);
    return function () { el.removeEventListener('pointermove', move); el.style.removeProperty('--tm-mx'); el.style.removeProperty('--tm-my'); };
  });

  register('skew', '[data-tm-skew]', function (el) {
    if (!HAS_GSAP) return function () {};
    var clamp = gsap.utils.clamp(-7, 7);
    var setter = gsap.quickSetter(el, 'skewY', 'deg');
    var cur = { v: 0 }, reset = null;
    var st = ScrollTrigger.create({ onUpdate: function (self) {
      var target = clamp(self.getVelocity() / -520);
      if (Math.abs(target) > Math.abs(cur.v)) {              // only on a spike; ONE settling tween, no per-frame pileup
        cur.v = target;
        if (reset) reset.kill();
        reset = gsap.to(cur, { v: 0, duration: 0.7, ease: 'power3', onUpdate: function () { setter(cur.v); } });
      }
    } });
    return function () { st.kill(); if (reset) reset.kill(); cur.v = 0; setter(0); gsap.set(el, { clearProps: 'transform' }); };
  });

  register('wipe', '[data-tm-wipe]', function (el) {
    if (!HAS_GSAP) return function () {};
    var top = el.querySelector('[data-tm-wipe-top]'); if (!top) return function () {};
    var tw = gsap.fromTo(top, { clipPath: 'inset(0 100% 0 0)' }, {
      clipPath: 'inset(0 0% 0 0)', ease: 'none',
      scrollTrigger: { trigger: el, start: 'top 72%', end: 'bottom 72%', scrub: true } });
    return function () { if (tw.scrollTrigger) tw.scrollTrigger.kill(); tw.kill(); gsap.set(top, { clearProps: 'clipPath' }); };
  });

  register('kinetic', '[data-tm-kinetic]', function (el) {
    if (!HAS_GSAP) return function () {};
    var original = el.innerHTML;
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    var segs = original.split(/<br\s*\/?>/i);
    el.innerHTML = segs.map(function (seg) {
      var chars = seg.replace(/<[^>]+>/g, '').split('').map(function (c) {
        return '<span class="tm-kchar">' + (c === ' ' ? '&nbsp;' : c) + '</span>';
      }).join('');
      return '<span class="tm-kline" aria-hidden="true">' + chars + '</span>';
    }).join('<br>');
    var chars = el.querySelectorAll('.tm-kchar');
    var o = { yPercent: 130, opacity: 0, rotation: 6, filter: 'blur(6px)', stagger: 0.03, duration: 0.8, ease: 'back.out(1.4)' };
    var tw;
    if (el.getBoundingClientRect().top < (window.innerHeight || 800) * 0.9) tw = gsap.from(chars, o);
    else { o.scrollTrigger = { trigger: el, start: 'top 85%', once: true }; tw = gsap.from(chars, o); }
    return function () { if (tw && tw.scrollTrigger) tw.scrollTrigger.kill(); if (tw) tw.kill(); el.innerHTML = original; el.removeAttribute('aria-label'); };
  });

  register('fadetitle', '[data-tm-fadetitle]', function (el) {
    if (!HAS_GSAP) return function () {};
    var title = el.querySelector('[data-tm-fadetitle-el]') || el;
    var tl = gsap.timeline({ scrollTrigger: {
      trigger: el, start: 'top top', end: '+=' + Math.round((window.innerHeight || 800) * 1.1),
      pin: true, scrub: true, invalidateOnRefresh: true, anticipatePin: 1, refreshPriority: 1000 - pinIndex(el) } });
    tl.fromTo(title, { scale: 0.92, autoAlpha: 0.15 }, { scale: 1.28, autoAlpha: 1, ease: 'none', duration: 0.5 })
      .to(title, { scale: 1.6, autoAlpha: 0, ease: 'none', duration: 0.5 });
    return function () { if (tl.scrollTrigger) tl.scrollTrigger.kill(); tl.kill(); gsap.set(title, { clearProps: 'all' }); };
  });

  register('flipgrid', '[data-tm-flipgrid]', function (el) {
    if (!HAS_GSAP) { el.classList.add('is-morphed'); return function () { el.classList.remove('is-morphed'); }; }
    var items = [].slice.call(el.querySelectorAll('[data-tm-flip-item]'));
    if (!items.length) return function () {};
    var deltas = [];
    function measure() {
      gsap.set(items, { clearProps: 'transform' });
      el.classList.remove('is-morphed');
      var a = items.map(function (it) { return it.getBoundingClientRect(); });
      el.classList.add('is-morphed');
      var b = items.map(function (it) { return it.getBoundingClientRect(); });
      el.classList.remove('is-morphed');
      deltas = items.map(function (it, i) {
        return { dx: b[i].left - a[i].left, dy: b[i].top - a[i].top,
                 sx: (a[i].width ? b[i].width / a[i].width : 1), sy: (a[i].height ? b[i].height / a[i].height : 1) };
      });
    }
    measure();
    var st = ScrollTrigger.create({
      trigger: el, start: 'top top', end: '+=' + Math.round((window.innerHeight || 800) * 1.4),
      pin: true, scrub: true, invalidateOnRefresh: true, anticipatePin: 1, refreshPriority: 1000 - pinIndex(el),
      onRefresh: measure,
      onUpdate: function (self) {
        var p = self.progress;
        items.forEach(function (it, i) {
          var d = deltas[i];
          gsap.set(it, { x: d.dx * p, y: d.dy * p, scaleX: 1 + (d.sx - 1) * p, scaleY: 1 + (d.sy - 1) * p, transformOrigin: 'top left' });
        });
      }
    });
    return function () { st.kill(); gsap.set(items, { clearProps: 'all' }); el.classList.remove('is-morphed'); };
  });

  register('mosaic', '[data-tm-mosaic]', function (el) {
    if (!HAS_GSAP) return function () {};
    var tw = gsap.from(el.children, {
      x: function () { return gsap.utils.random(-400, 400); },
      y: function () { return gsap.utils.random(-260, 260); },
      rotation: function () { return gsap.utils.random(-80, 80); },
      scale: 0.2, autoAlpha: 0, stagger: { amount: 0.7, from: 'random' },
      duration: 1.1, ease: 'power3.out',
      scrollTrigger: { trigger: el, start: 'top 75%', once: true } });
    return function () { if (tw.scrollTrigger) tw.scrollTrigger.kill(); tw.kill(); gsap.set(el.children, { clearProps: 'all' }); };
  });register('compare', '[data-tm-compare]', function (el) {
    var after = el.querySelector('[data-tm-compare-after]');
    var handle = el.querySelector('[data-tm-compare-handle]');
    if (!after) return function () {};
    var dragging = false;
    function setPos(clientX) {
      var r = el.getBoundingClientRect();
      var p = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
      after.style.clipPath = 'inset(0 0 0 ' + (p * 100) + '%)';
      if (handle) handle.style.left = (p * 100) + '%';
    }
    function down(e) { dragging = true; setPos(e.clientX); }
    function move(e) { if (dragging) setPos(e.clientX); }
    function up() { dragging = false; }
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    var r0 = el.getBoundingClientRect(); setPos(r0.left + r0.width / 2);   // start at 50%
    return function () {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      after.style.clipPath = ''; if (handle) handle.style.left = '';
    };
  });  register('backdrop', '[data-tm-backdrop]', function (el) {
    // Full-bleed background stays put (CSS position:sticky); cards scroll over it.
    // Pure layout, no animation -> nothing to disable for reduced-motion.
    return function () {};
  });

  /* ======================= MutationObserver (opt-in) ======================= */
  var observers = [];
  function observe(container) {
    if (!window.MutationObserver) return;
    var mo = new MutationObserver(function (muts) {
      for (var m = 0; m < muts.length; m++) {
        var added = muts[m].addedNodes;
        for (var a = 0; a < added.length; a++) {
          if (added[a].nodeType === 1) bindAll(added[a]);   // binds only unbound -> no double-bind
        }
      }
    });
    mo.observe(container, { childList: true, subtree: true });
    observers.push(mo);
  }

  /* ======================= smooth scroll (Lenis, OPT-IN flourish) ======================= */
  // Off by default; per-Build flag (html[data-tm-smooth] or window.TM_SMOOTH). Off on touch + reduced-motion.
  // Interpolates each wheel detent into a glide so big mouse steps don't jump. Synced to ScrollTrigger.
  function tickLenis(time) { if (lenis) lenis.raf(time * 1000); }
  function startSmooth() {
    if (!HAS_LENIS || !HAS_GSAP || lenis || !smoothWanted || mqReduce.matches || mqCoarse.matches) return;
    lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 0.9, smoothWheel: true, touchMultiplier: 1.2 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(tickLenis);
    gsap.ticker.lagSmoothing(0);
  }
  function stopSmooth() {
    if (!lenis) return;
    gsap.ticker.remove(tickLenis);
    try { lenis.destroy(); } catch (e) {}
    lenis = null;
    if (HAS_GSAP) gsap.ticker.lagSmoothing(500, 33);
  }
  function setSmooth(v) { smoothWanted = !!v; if (smoothWanted && enabled) startSmooth(); else stopSmooth(); }

  /* ======================= enable / disable ======================= */
  function enable() {
    if (forcedOff) return;
    document.documentElement.classList.add('tm-active');    // master switch ON (Tier 0 + Tier 1)
    enabled = true;
    bindAll(document);
    if (HAS_GSAP) { startSmooth(); ScrollTrigger.refresh(); }
  }

  function disable() {
    document.documentElement.classList.remove('tm-active'); // master switch OFF (Tier 0 reverts via CSS)
    enabled = false;
    stopSmooth();
    for (var i = 0; i < instances.length; i++) { try { instances[i].kill(); } catch (e) {} }
    if (HAS_GSAP) { var all = ScrollTrigger.getAll(); for (var k = 0; k < all.length; k++) all[k].kill(); }
    // reset idempotency guards so a later enable() can re-bind (ChatGPT patch)
    var bound = document.querySelectorAll('[data-tm-status="bound"]');
    for (var b = 0; b < bound.length; b++) delete bound[b].dataset.tmStatus;
    instances.length = 0;
  }

  /* ======================= diagnostics (headless-readable) ======================= */
  function state() {
    var c = { reveal: 0, parallax: 0, stack: 0, snap: 0, trail: 0, hover: 0, magnetic: 0, htrack: 0, splittext: 0, marquee: 0, count: 0, spotlight: 0, skew: 0, wipe: 0, kinetic: 0, fadetitle: 0, flipgrid: 0, mosaic: 0, compare: 0, backdrop: 0 };
    for (var i = 0; i < instances.length; i++) if (c[instances[i].engine] != null) c[instances[i].engine]++;
    var revealEls = document.querySelectorAll('[data-tm-reveal]');
    var parked = 0;
    for (var r = 0; r < revealEls.length; r++) {
      if (parseFloat(getComputedStyle(revealEls[r]).opacity) < 0.05) parked++;
    }
    // per-engine unique-trigger check: how many distinct ScrollTriggers per engine
    var stStack = 0, stSnap = 0, stHtrack = 0;
    if (HAS_GSAP) {
      ScrollTrigger.getAll().forEach(function (st) {
        var t = st.trigger; if (!t) return;
        if (t.matches && t.matches('[data-tm-stack]')) stStack++;
        if (t.matches && t.matches('[data-tm-snap]')) stSnap++;
        if (t.matches && t.matches('[data-tm-htrack]')) stHtrack++;
      });
    }
    return {
      standardsMode: document.compatMode === 'CSS1Compat',
      active: document.documentElement.classList.contains('tm-active'),
      reducedMotion: mqReduce.matches,
      forcedOff: forcedOff,
      supportsScrollDrivenCSS: !!supportsSDA,
      gsap: HAS_GSAP,
      smooth: !!lenis,
      scrollTriggersTotal: HAS_GSAP ? ScrollTrigger.getAll().length : 0,
      scrollTriggersStack: stStack,
      scrollTriggersSnap: stSnap,
      scrollTriggersHtrack: stHtrack,
      scrollTriggersPinned: (HAS_GSAP ? ScrollTrigger.getAll().filter(function(x){return x.trigger&&x.trigger.matches(PIN_SEL);}).length : 0),
      instances: c,
      boundNodes: document.querySelectorAll('[data-tm-status="bound"]').length,
      revealTargets: revealEls.length,
      revealParkedHidden: parked,
      domInstances: {
        reveal: document.querySelectorAll('[data-tm-reveal]').length,
        parallax: document.querySelectorAll('[data-tm-parallax]').length,
        stack: document.querySelectorAll('[data-tm-stack]').length,
        snap: document.querySelectorAll('[data-tm-snap]').length,
        trail: document.querySelectorAll('[data-tm-trail]').length,
        hover: document.querySelectorAll('[data-tm-hover]').length,
        magnetic: document.querySelectorAll('[data-tm-magnetic]').length,
        htrack: document.querySelectorAll('[data-tm-htrack]').length,
        splittext: document.querySelectorAll('[data-tm-splittext]').length,
        marquee: document.querySelectorAll('[data-tm-marquee]').length,
        count: document.querySelectorAll('[data-tm-count]').length,
        spotlight: document.querySelectorAll('[data-tm-spotlight]').length,
        skew: document.querySelectorAll('[data-tm-skew]').length,
        wipe: document.querySelectorAll('[data-tm-wipe]').length,
        kinetic: document.querySelectorAll('[data-tm-kinetic]').length,
        fadetitle: document.querySelectorAll('[data-tm-fadetitle]').length,
        flipgrid: document.querySelectorAll('[data-tm-flipgrid]').length,
        mosaic: document.querySelectorAll('[data-tm-mosaic]').length,
        compare: document.querySelectorAll('[data-tm-compare]').length,
        backdrop: document.querySelectorAll('[data-tm-backdrop]').length
      }
    };
  }

  function forceOff(v) { forcedOff = !!v; if (v) disable(); else enable(); }
  function toggle() { if (enabled) disable(); else enable(); }

  window.TM = {
    enable: enable, disable: disable, toggle: toggle, state: state,
    forceOff: forceOff, bindAll: bindAll, observe: observe, setSmooth: setSmooth
  };

  /* ======================= boot ======================= */
  function boot() {
    if (HAS_GSAP) gsap.registerPlugin(ScrollTrigger);
    smoothWanted = (document.documentElement.hasAttribute('data-tm-smooth') || !!window.TM_SMOOTH);
    // opt-in observers
    var obsRoots = document.querySelectorAll('[data-tm-observe]');
    for (var o = 0; o < obsRoots.length; o++) observe(obsRoots[o]);

    if (mqReduce.matches) {
      enabled = false;                 // honor reduced motion: stay static + visible
    } else {
      enable();
    }
    // recompute pinned/scrub markers after fonts + full load (G6)
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (HAS_GSAP && enabled) ScrollTrigger.refresh(); });
    }
    window.addEventListener('load', function () { if (HAS_GSAP && enabled) ScrollTrigger.refresh(); });
    mqReduce.addEventListener('change', function (e) { if (e.matches) disable(); else if (!forcedOff) enable(); });

    document.dispatchEvent(new CustomEvent('tm:ready'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();