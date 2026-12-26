(function () {
  'use strict';

  var DATA = window.__MEMORY_DATA__;
  if (!DATA || !DATA.photos || !DATA.chapters) return;

  var photos = DATA.photos;
  var chapters = DATA.chapters;
  var site = DATA.site || {};

  var reducedMotion = false;
  try {
    reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (err) {
    reducedMotion = false;
  }

  var state = { filter: 'all', lbIndex: -1, play: 'idle', playTimer: null };
  var lenis = null;
  var dialog = null;
  var lastTrigger = null;
  var preloaders = [];
  var AUTOPLAY_MS = 5000;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function chapterBySlug(slug) {
    for (var i = 0; i < chapters.length; i++) if (chapters[i].slug === slug) return chapters[i];
    return null;
  }

  function photoById(id) {
    for (var i = 0; i < photos.length; i++) if (photos[i].id === id) return photos[i];
    return null;
  }

  function photoIndex(id) {
    for (var i = 0; i < photos.length; i++) if (photos[i].id === id) return i;
    return -1;
  }

  function hasGsap() { return typeof window.gsap !== 'undefined' && typeof window.gsap.fromTo === 'function'; }

  function srcset(list) {
    return list
      .filter(Boolean)
      .map(function (v) { return v.src + ' ' + v.w + 'w'; })
      .join(', ');
  }

  /* ------------------------------------------------------------------ *
   * Photo wall: masonry cards + chapter filter + URL sync
   * ------------------------------------------------------------------ */

  function countLabel(slug) {
    if (slug === 'all') return '共 ' + photos.length + ' 张 · ' + chapters.length + ' 个章节';
    var chapter = chapterBySlug(slug);
    var n = photos.filter(function (p) { return p.chapter === slug; }).length;
    return chapter.no + ' ' + chapter.name + ' · ' + n + ' 张';
  }

  function buildCard(photo) {
    var card = document.createElement('article');
    card.className = 'card' + (photo.small ? ' is-small' : '');
    card.dataset.id = photo.id;
    card.dataset.chapter = photo.chapter;
    if (photo.small) card.style.setProperty('--card-max', Math.round(photo.w / 1.25) + 'px');

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-btn';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-label', '查看大图：NO.' + photo.no);

    var media = document.createElement('span');
    media.className = 'card-media';
    media.style.aspectRatio = photo.w + ' / ' + photo.h;
    media.style.backgroundImage = 'url("' + photo.lqip + '")';

    var img = document.createElement('img');
    img.src = photo.thumb.src;
    img.srcset = srcset([photo.thumb, photo.mid]);
    img.sizes = '(min-width: 1280px) 25vw, (min-width: 1024px) 33vw, 50vw';
    img.width = photo.w;
    img.height = photo.h;
    img.alt = photo.alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    media.appendChild(img);

    var cap = document.createElement('span');
    cap.className = 'card-cap';
    var no = document.createElement('span');
    no.className = 'card-no';
    no.textContent = 'NO.' + photo.no;
    var ch = document.createElement('span');
    ch.className = 'card-chapter';
    ch.textContent = photo.chapterName;
    cap.appendChild(no);
    cap.appendChild(ch);

    btn.appendChild(media);
    btn.appendChild(cap);
    card.appendChild(btn);
    return card;
  }

  function renderWall() {
    var grid = $('#wall-grid');
    if (!grid) return;
    var frag = document.createDocumentFragment();
    photos.forEach(function (photo) { frag.appendChild(buildCard(photo)); });
    grid.textContent = '';
    grid.appendChild(frag);
  }

  function syncURL() {
    try {
      var url = new URL(window.location.href);
      if (state.filter === 'all') url.searchParams.delete('chapter');
      else url.searchParams.set('chapter', state.filter);
      window.history.replaceState(null, '', url.toString());
    } catch (err) { /* URL sync is a convenience; never break filtering for it */ }
  }

  function applyFilter(slug, options) {
    options = options || {};
    var animate = options.animate !== false;
    var updateURL = options.updateURL !== false;
    if (slug !== 'all' && !chapterBySlug(slug)) slug = 'all';
    state.filter = slug;

    var cards = $$('#wall-grid .card');
    var canAnimate = animate && hasGsap() && !reducedMotion;
    var canFlip =
      canAnimate && typeof window.Flip !== 'undefined' && typeof window.Flip.getState === 'function';
    var flipState = null;

    if (canFlip) {
      window.Flip.killFlipsOf(cards);
      window.gsap.set(cards, { clearProps: 'opacity,transform' });
      flipState = window.Flip.getState(cards);
    } else if (canAnimate) {
      window.gsap.killTweensOf(cards);
    }

    $$('#wall-tabs .tab').forEach(function (tab) {
      var active = tab.dataset.chapter === slug;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    var shown = [];
    cards.forEach(function (card) {
      var visible = slug === 'all' || card.dataset.chapter === slug;
      card.hidden = !visible;
      if (visible) {
        // Filtering animates these cards itself; mark them so the ScrollTrigger.batch reveal
        // never runs a second fade on top of the filter transition.
        card.dataset.revealed = '1';
        shown.push(card);
      }
    });

    var countEl = $('#wall-count');
    if (countEl) countEl.textContent = countLabel(slug);

    if (updateURL) syncURL();

    if (canFlip) {
      window.Flip.from(flipState, {
        duration: 0.4,
        ease: 'power2.out',
        scale: true,
        absolute: true,
        stagger: { each: 0.008, from: 'start' },
        onEnter: function (els) {
          return window.gsap.fromTo(
            els,
            { opacity: 0, scale: 0.96 },
            { opacity: 1, scale: 1, duration: 0.3, clearProps: 'opacity,transform' }
          );
        },
        onLeave: function (els) {
          return window.gsap.to(els, { opacity: 0, scale: 0.96, duration: 0.22 });
        },
        onComplete: function () {
          window.gsap.set(cards, { clearProps: 'opacity,transform' });
          if (typeof window.ScrollTrigger !== 'undefined') window.ScrollTrigger.refresh();
        },
      });
    } else if (canAnimate && shown.length) {
      window.gsap.fromTo(
        shown,
        { opacity: 0, y: 12 },
        {
          opacity: 1, y: 0, duration: 0.3, stagger: { each: 0.008 },
          overwrite: true, clearProps: 'opacity,transform',
        }
      );
    }
  }

  function readInitialFilter() {
    var slug = null;
    try { slug = new URLSearchParams(window.location.search).get('chapter'); } catch (err) { slug = null; }
    if (slug && slug !== 'all' && chapterBySlug(slug)) {
      applyFilter(slug, { animate: false, updateURL: false });
      var wall = $('#wall');
      if (wall) {
        window.requestAnimationFrame(function () {
          wall.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
        });
      }
    } else {
      applyFilter('all', { animate: false, updateURL: Boolean(slug) });
    }
  }

  function bindFilters() {
    var tabs = $('#wall-tabs');
    if (tabs) {
      tabs.addEventListener('click', function (event) {
        var tab = event.target.closest ? event.target.closest('.tab') : null;
        if (!tab || !tabs.contains(tab)) return;
        applyFilter(tab.dataset.chapter);
      });
    }
    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('[data-chapter-link]') : null;
      if (!link) return;
      applyFilter(link.dataset.chapterLink);
    });
  }

  /* ------------------------------------------------------------------ *
   * "Now showing" film strip: two auto-scrolling rows
   * ------------------------------------------------------------------ */

  function buildFilmItem(photo, isClone) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'film-item';
    btn.dataset.id = photo.id;
    btn.setAttribute('aria-label', '查看大图：NO.' + photo.no);
    btn.tabIndex = -1; // roving tabindex is assigned after rendering

    var img = document.createElement('img');
    img.src = photo.thumb.src;
    img.srcset = srcset([photo.thumb, photo.mid]);
    img.sizes = '320px';
    img.width = photo.w;
    img.height = photo.h;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    btn.appendChild(img);
    return btn;
  }

  function buildFilmGroup(isClone, offset) {
    var group = document.createElement('div');
    group.className = 'film-group';
    if (isClone) group.setAttribute('aria-hidden', 'true');
    for (var i = 0; i < photos.length; i++) {
      group.appendChild(buildFilmItem(photos[(i + offset) % photos.length], isClone));
    }
    return group;
  }

  function renderFilmstrip() {
    $$('.film-row').forEach(function (row, rowIndex) {
      var track = $('.film-track', row);
      if (!track) return;
      var isRowB = rowIndex % 2 === 1;
      // Row B starts halfway through the sequence so the two rows never line up vertically.
      var offset = isRowB ? Math.floor(photos.length / 2) : 0;
      track.textContent = '';
      if (isRowB) {
        // Row B animates from translateX(-50%) to 0, so its first frame shows the SECOND group.
        // Put the aria-hidden duplicate first and the real, focusable group second.
        track.appendChild(buildFilmGroup(true, offset));
        track.appendChild(buildFilmGroup(false, offset));
      } else {
        track.appendChild(buildFilmGroup(false, offset));
        track.appendChild(buildFilmGroup(true, offset));
      }
    });
  }

  function isFilmPaused() {
    var film = $('#film');
    return film ? film.classList.contains('is-paused') : false;
  }

  function setFilmPaused(paused) {
    var film = $('#film');
    var toggle = $('#film-toggle');
    if (!film || !toggle) return;
    film.classList.toggle('is-paused', paused);
    toggle.setAttribute('aria-pressed', paused ? 'true' : 'false');
    toggle.textContent = paused ? '播放' : '暂停';
  }

  function measureFilm() {
    $$('.film-row .film-track').forEach(function (track) {
      var group = $('.film-group', track);
      if (!group) return;
      var width = group.getBoundingClientRect().width;
      var duration = Math.max(60, width / 38);
      track.style.setProperty('--film-duration', duration.toFixed(1) + 's');
    });
  }

  function initFilmRoving() {
    $$('.film-row').forEach(function (row) {
      var real = $$('.film-group:not([aria-hidden]) .film-item', row);
      real.forEach(function (btn, index) { btn.tabIndex = index === 0 ? 0 : -1; });
    });
  }

  function initFilmstrip() {
    var toggle = $('#film-toggle');
    if (!toggle) return;
    initFilmRoving();
    measureFilm();
    if (reducedMotion) setFilmPaused(true);
    toggle.addEventListener('click', function () { setFilmPaused(!isFilmPaused()); });

    var rows = $('.film-rows');
    if (rows) {
      rows.addEventListener('keydown', function (event) {
        var btn = event.target.closest ? event.target.closest('.film-item') : null;
        if (!btn) return;
        var group = btn.closest('.film-group:not([aria-hidden])');
        if (!group) return;
        var items = $$('.film-item', group);
        var index = items.indexOf(btn);
        var next = -1;
        if (event.key === 'ArrowRight') next = (index + 1) % items.length;
        else if (event.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = items.length - 1;
        if (next < 0) return;
        event.preventDefault();
        items.forEach(function (item, i) { item.tabIndex = i === next ? 0 : -1; });
        items[next].focus({ preventScroll: true });
      });
    }

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(measureFilm, 150);
    });
    window.addEventListener('load', measureFilm);
  }

  /* ------------------------------------------------------------------ *
   * Lightbox: full photo, keyboard, swipe, download original
   * ------------------------------------------------------------------ */

  function bestSrc(photo) {
    return (photo.large || photo.mid || photo.thumb).src;
  }

  function preloadNeighbours() {
    preloaders = [];
    [-1, 1].forEach(function (offset) {
      var neighbour = photos[(state.lbIndex + offset + photos.length) % photos.length];
      if (!neighbour) return;
      var img = new Image();
      img.src = bestSrc(neighbour);
      preloaders.push(img);
    });
  }

  function showPhoto(index) {
    if (!dialog || !photos.length) return;
    var photo = photos[(index + photos.length) % photos.length];
    state.lbIndex = photoIndex(photo.id);
    var img = $('#lb-img');
    if (img) {
      img.src = bestSrc(photo);
      img.alt = photo.alt;
      img.width = photo.w;
      img.height = photo.h;
    }
    var no = $('#lb-no');
    if (no) no.textContent = 'NO.' + photo.no;
    var chapter = $('#lb-chapter');
    if (chapter) chapter.textContent = photo.chapterNo + ' ' + photo.chapterName;
    var dl = $('#lb-download');
    if (dl) {
      dl.href = photo.original;
      dl.setAttribute('download', photo.downloadName);
    }
    preloadNeighbours();
    afterShowPhoto();
    restartKenBurns();
  }

  function stepPhoto(delta) {
    if (!dialog || !isDialogOpen()) return;
    if (state.play === 'playing') {
      showPhoto(state.lbIndex + delta);
      scheduleNext();
    } else if (state.play === 'paused') {
      showPhoto(state.lbIndex + delta);
    } else {
      if (state.play === 'ended') setPlayState('idle');
      showPhoto(state.lbIndex + delta);
    }
  }

  function isDialogOpen() {
    return !!dialog && (dialog.open === true || dialog.hasAttribute('open'));
  }

  function openLightbox(id, trigger) {
    if (!dialog) return;
    var index = photoIndex(id);
    if (index < 0) return;
    lastTrigger = trigger || document.activeElement;
    clearPlayTimer();
    setPlayState('idle');
    showPhoto(index);
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      // Fallback for browsers without <dialog>.showModal (e.g. Safari 15.0-15.3):
      // the dialog is fixed + z-index 200, Esc is handled in keydown, close() goes through closeLightbox().
      dialog.setAttribute('open', '');
      var closeBtn = $('#lb-close');
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    }
    document.documentElement.classList.add('lb-open');
    if (lenis) lenis.stop();
  }

  function closeLightbox() {
    if (!dialog || !isDialogOpen()) return;
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
      handleLightboxClosed();
    }
  }

  /* On phones the side arrows would cover the photo, so they move into the bottom action bar. */
  function placeArrows() {
    var actions = $('.lb-actions');
    var stage = $('#lb-stage');
    var prev = $('#lb-prev');
    var next = $('#lb-next');
    if (!actions || !stage || !prev || !next) return;
    var compact = window.matchMedia('(max-width: 767px)').matches;
    if (compact) {
      if (prev.parentNode !== actions) {
        actions.insertBefore(prev, actions.firstChild);
        actions.appendChild(next);
      }
    } else if (prev.parentNode !== stage) {
      stage.insertBefore(prev, stage.firstChild);
      stage.appendChild(next);
    }
  }

  function handleLightboxClosed() {
    document.documentElement.classList.remove('lb-open');
    if (lenis) lenis.start();
    stopPlay();
    var target = lastTrigger;
    lastTrigger = null;
    // Never hand focus to an aria-hidden duplicate film item; the pause/play button is always visible.
    if (target && target.closest && target.closest('.film-group[aria-hidden="true"]')) target = $('#film-toggle');
    if (target && target.isConnected && target.offsetParent !== null) {
      target.focus({ preventScroll: true });
    } else {
      var activeTab = $('.tab.is-active');
      if (activeTab) activeTab.focus({ preventScroll: true });
    }
  }

  function isBackdropTarget(target) {
    return (
      target === dialog ||
      (target && target.classList && (target.classList.contains('lb-shell') || target.classList.contains('lb-stage')))
    );
  }

  function bindLightbox() {
    dialog = $('#lightbox');
    if (!dialog) return;

    var grid = $('#wall-grid');
    if (grid) {
      grid.addEventListener('click', function (event) {
        var btn = event.target.closest ? event.target.closest('.card-btn') : null;
        if (!btn) return;
        var card = btn.closest('.card');
        if (card) openLightbox(card.dataset.id, btn);
      });
    }

    var film = $('.film-rows');
    if (film) {
      film.addEventListener('click', function (event) {
        var btn = event.target.closest ? event.target.closest('.film-item') : null;
        if (!btn) return;
        // aria-hidden duplicates are still clickable for pointer users; focus return is remapped below.
        openLightbox(btn.dataset.id, btn);
      });
    }

    $('#lb-close').addEventListener('click', closeLightbox);
    $('#lb-prev').addEventListener('click', function () { stepPhoto(-1); });
    $('#lb-next').addEventListener('click', function () { stepPhoto(1); });
    $('#lb-play').addEventListener('click', handlePlayButton);

    placeArrows();
    var compactMq = window.matchMedia('(max-width: 767px)');
    if (typeof compactMq.addEventListener === 'function') compactMq.addEventListener('change', placeArrows);
    else if (typeof compactMq.addListener === 'function') compactMq.addListener(placeArrows);
    window.addEventListener('resize', placeArrows);

    dialog.addEventListener('click', function (event) {
      if (isBackdropTarget(event.target)) closeLightbox();
    });

    dialog.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepPhoto(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepPhoto(-1);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        closeLightbox();
      } else if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        handlePlayButton();
      }
    });

    dialog.addEventListener('close', handleLightboxClosed);

    var stage = $('#lb-stage');
    var startX = 0;
    var startY = 0;
    var tracking = false;
    if (stage) {
      stage.addEventListener('pointerdown', function (event) {
        if (event.pointerType !== 'touch') return;
        tracking = true;
        startX = event.clientX;
        startY = event.clientY;
      });
      stage.addEventListener('pointerup', function (event) {
        if (!tracking) return;
        tracking = false;
        var dx = event.clientX - startX;
        var dy = event.clientY - startY;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) stepPhoto(dx < 0 ? 1 : -1);
      });
      stage.addEventListener('pointercancel', function () { tracking = false; });
    }
  }

  /* ------------------------------------------------------------------ *
   * Auto slideshow: Ken Burns, ticks, pause/resume, end state & replay
   * ------------------------------------------------------------------ */

  function initTicks() {
    var wrap = $('#lb-ticks');
    if (!wrap) return;
    wrap.textContent = '';
    for (var i = 0; i < photos.length; i++) {
      var tick = document.createElement('span');
      tick.className = 'lb-tick';
      wrap.appendChild(tick);
    }
  }

  function updateTicks() {
    $$('#lb-ticks .lb-tick').forEach(function (tick, i) {
      tick.classList.toggle('is-done', i < state.lbIndex);
      tick.classList.toggle('is-current', i === state.lbIndex);
    });
  }

  function autoplayMs() {
    var fromBody = Number(document.body.dataset.autoplayMs);
    if (fromBody > 0) return fromBody;
    var fromSite = Number(site.autoplay_ms);
    return fromSite > 0 ? fromSite : 5000;
  }

  function clearPlayTimer() {
    if (state.playTimer) {
      window.clearTimeout(state.playTimer);
      state.playTimer = null;
    }
  }

  /* (Re)starts the slow zoom on the current <img>; removing and re-adding the class restarts the keyframes.
     Called whenever the photo changes while playing, otherwise the animation would stay at its 1.06 end state. */
  function restartKenBurns() {
    var img = $('#lb-img');
    if (!img) return;
    img.classList.remove('is-kenburns');
    if (state.play === 'playing' && !reducedMotion) {
      img.style.setProperty('--autoplay-ms', AUTOPLAY_MS + 'ms');
      void img.offsetWidth;
      img.classList.add('is-kenburns');
    }
  }

  function setPlayState(next) {
    state.play = next;
    var btn = $('#lb-play');
    var status = $('#lb-status');
    if (next !== 'playing') clearPlayTimer();
    if (dialog) {
      if (next === 'ended') dialog.dataset.ended = 'true';
      else delete dialog.dataset.ended;
    }
    if (btn) {
      btn.setAttribute('aria-pressed', next === 'playing' || next === 'paused' ? 'true' : 'false');
      btn.textContent =
        next === 'playing' ? '暂停' : next === 'paused' ? '继续' : next === 'ended' ? '重播' : '自动放映';
    }
    if (status) status.textContent = next === 'ended' ? '放映结束' : next === 'paused' ? '已暂停' : '';
    restartKenBurns();
  }

  function scheduleNext() {
    clearPlayTimer();
    state.playTimer = window.setTimeout(function () {
      state.playTimer = null;
      if (state.play !== 'playing') return;
      if (state.lbIndex >= photos.length - 1) {
        setPlayState('ended');
        return;
      }
      showPhoto(state.lbIndex + 1);
      scheduleNext();
    }, AUTOPLAY_MS);
  }

  function startPlay() {
    if (!dialog || !isDialogOpen()) return;
    if (state.play === 'ended' || state.lbIndex >= photos.length - 1) showPhoto(0);
    AUTOPLAY_MS = autoplayMs();
    setPlayState('playing');
    scheduleNext();
  }

  function pausePlay() {
    if (state.play !== 'playing') return;
    setPlayState('paused');
  }

  function resumePlay() {
    if (state.play !== 'paused') return;
    AUTOPLAY_MS = autoplayMs();
    setPlayState('playing');
    scheduleNext();
  }

  function stopPlay() {
    clearPlayTimer();
    if (state.play !== 'idle') setPlayState('idle');
  }

  function handlePlayButton() {
    if (!dialog || !isDialogOpen()) return;
    if (state.play === 'playing') pausePlay();
    else if (state.play === 'paused') resumePlay();
    else startPlay();
  }

  /* ------------------------------------------------------------------ *
   * Motion: GSAP intro, scroll reveals, Lenis smooth scrolling
   * ------------------------------------------------------------------ */

  function afterShowPhoto() { updateTicks(); }

  /* ------------------------------------------------------------------ *
   * Cinema cover: aim the projector beam at the lens and the cover photo
   * ------------------------------------------------------------------ */

  function offsetWithin(el, ancestor) {
    var x = 0;
    var y = 0;
    var node = el;
    while (node && node !== ancestor) {
      x += node.offsetLeft;
      y += node.offsetTop;
      node = node.offsetParent;
    }
    return { x: x, y: y, w: el.offsetWidth, h: el.offsetHeight };
  }

  /* Layout boxes (not getBoundingClientRect) so the GSAP intro transforms never skew the aim. */
  function updateBeam() {
    var hero = $('.hero');
    var beam = $('.hero-beam');
    var lens = $('.projector-lens');
    var figure = $('.hero-figure');
    if (!hero || !beam || !lens || !figure) return;
    var l = offsetWithin(lens, hero);
    var f = offsetWithin(figure, hero);
    if (!l.w || !f.w) return;
    var x0 = l.x + l.w / 2;
    var y0 = l.y + l.h / 2;
    var farLeft = f.x + f.w * 0.05;
    var farRight = f.x + f.w + 46;
    var topY = f.y - 28;
    var botY = f.y + f.h + 28;
    var points = [
      [x0, y0 - 4],
      [farLeft, topY],
      [farRight, topY - 12],
      [farRight, botY + 12],
      [farLeft, botY],
      [x0, y0 + 4],
    ];
    beam.style.clipPath =
      'polygon(' +
      points
        .map(function (pt) { return pt[0].toFixed(1) + 'px ' + pt[1].toFixed(1) + 'px'; })
        .join(', ') +
      ')';
  }

  function initHeroStage() {
    updateBeam();
    var raf = null;
    var schedule = function () {
      if (raf) return;
      raf = window.requestAnimationFrame(function () {
        raf = null;
        updateBeam();
      });
    };
    window.addEventListener('resize', schedule);
    window.addEventListener('load', schedule);
    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(schedule);
    }
  }

  function bindSmoothAnchors() {
    document.addEventListener('click', function (event) {
      var link = event.target.closest ? event.target.closest('a[href^="#"]') : null;
      if (!link) return;
      var hash = link.getAttribute('href');
      if (!hash || hash.length < 2) return;
      var target = document.getElementById(hash.slice(1));
      if (!target || !lenis) return;
      event.preventDefault();
      // Pass an absolute document offset rather than the element: Lenis resolves element targets
      // against its internal scroll position, which can lag behind programmatic native scrolls.
      var top = Math.max(0, target.getBoundingClientRect().top + window.scrollY);
      lenis.scrollTo(top, {
        duration: 1.05,
        force: true,
        onComplete: function () {
          // Native anchors move the hash and focus the target; do the same so the next Tab
          // continues from the destination instead of jumping back to the link at the top.
          try {
            var url = new URL(window.location.href);
            url.hash = hash;
            window.history.replaceState(null, '', url.toString());
          } catch (err) { /* hash sync is a nicety */ }
          if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
          target.focus({ preventScroll: true });
        },
      });
    });
  }

  function playHeroIntro() {
    var gsap = window.gsap;
    var tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    tl.from('.hero-title-line', { y: 28, opacity: 0, duration: 0.7, stagger: 0.08, clearProps: 'opacity,transform' }, 0)
      .from('.hero-figure', { scale: 1.03, opacity: 0, duration: 0.75, clearProps: 'opacity,transform' }, 0.12)
      .from('.hero-sub', { y: 12, opacity: 0, duration: 0.55, clearProps: 'opacity,transform' }, 0.24)
      .from('.hero-meta', { y: 12, opacity: 0, duration: 0.55, clearProps: 'opacity,transform' }, 0.32)
      .from('.hero-cta', { y: 12, opacity: 0, duration: 0.55, clearProps: 'opacity,transform' }, 0.4)
      .from('.projector', { y: 16, opacity: 0, duration: 0.6, clearProps: 'opacity,transform' }, 0.46)
      .from('.hero-index', { y: 10, opacity: 0, duration: 0.5, clearProps: 'opacity,transform' }, 0.5);
  }

  function setupScrollReveals() {
    var gsap = window.gsap;
    var st = window.ScrollTrigger;
    gsap.utils
      .toArray('.film-head, .wall-head, .wall-tabs, .ending-title, .ending-text, .ending-notice')
      .forEach(function (el) {
        gsap.from(el, {
          y: 22,
          opacity: 0,
          duration: 0.55,
          ease: 'power2.out',
          clearProps: 'opacity,transform',
          scrollTrigger: { trigger: el, start: 'top 90%', once: true },
        });
      });
    st.batch('.card', {
      start: 'top 94%',
      once: true,
      onEnter: function (batch) {
        var fresh = batch.filter(function (el) { return el.dataset.revealed !== '1'; });
        if (!fresh.length) return;
        fresh.forEach(function (el) { el.dataset.revealed = '1'; });
        gsap.fromTo(
          fresh,
          { y: 18, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.42, stagger: 0.03, ease: 'power2.out', overwrite: true, clearProps: 'opacity,transform' }
        );
      },
    });
  }

  function initMotion() {
    if (reducedMotion) return;
    var gsapOk = typeof window.gsap !== 'undefined';
    var stOk = gsapOk && typeof window.ScrollTrigger !== 'undefined';
    var flipOk = gsapOk && typeof window.Flip !== 'undefined';
    var lenisOk = typeof window.Lenis !== 'undefined';

    if (gsapOk) {
      var plugins = [];
      if (stOk) plugins.push(window.ScrollTrigger);
      if (flipOk) plugins.push(window.Flip);
      if (plugins.length && typeof window.gsap.registerPlugin === 'function') {
        window.gsap.registerPlugin.apply(window.gsap, plugins);
      }
    }

    if (lenisOk) {
      try {
        lenis = new window.Lenis({ autoRaf: false, lerp: 0.1, smoothWheel: true });
        if (gsapOk) {
          if (stOk) lenis.on('scroll', window.ScrollTrigger.update);
          window.gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
          window.gsap.ticker.lagSmoothing(0);
        } else {
          var loop = function (time) { lenis.raf(time); window.requestAnimationFrame(loop); };
          window.requestAnimationFrame(loop);
        }
      } catch (err) {
        lenis = null;
      }
    }

    if (gsapOk) {
      playHeroIntro();
      if (stOk) setupScrollReveals();
    }
    bindSmoothAnchors();
  }

  function init() {
    initHeroStage();
    renderWall();
    bindFilters();
    readInitialFilter();
    renderFilmstrip();
    initFilmstrip();
    initTicks();
    bindLightbox();
    initMotion();
  }

  init();
})();
