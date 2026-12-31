/* Shared navigation controller. Independent of asynchronous page content. */
(() => {
  'use strict';
  const header = document.querySelector('.site-header');
  const nav = document.getElementById('site-nav');
  const toggle = document.querySelector('.menu-toggle');
  if (!header || !nav || !toggle) return;

  const desktop = matchMedia('(min-width: 1240px)');
  const canHover = matchMedia('(hover: hover) and (pointer: fine)');
  const login = nav.querySelector('.login-dropdown');
  const loginToggle = login?.querySelector('.login-toggle');
  const loginLinks = login?.querySelector('.login-links');
  const setLogin = open => {
    if (!loginToggle || !loginLinks) return;
    loginToggle.setAttribute('aria-expanded', String(!!open));
    loginLinks.hidden = !open;
  };
  if (loginToggle && loginLinks) {
    login.addEventListener('pointerenter', e => {
      if (desktop.matches && canHover.matches && e.pointerType === 'mouse') setLogin(true);
    });
    login.addEventListener('pointerleave', e => {
      if (desktop.matches && canHover.matches && e.pointerType === 'mouse' &&
          !loginLinks.contains(document.activeElement)) setLogin(false);
    });
    loginToggle.addEventListener('click', e => {
      const mouseHover = desktop.matches && canHover.matches && e.detail > 0 && login.matches(':hover');
      setLogin(mouseHover || loginLinks.hidden);
    });
    login.addEventListener('focusout', e => {
      if (!login.contains(e.relatedTarget)) setLogin(false);
    });
    document.addEventListener('pointerdown', e => {
      if (!login.contains(e.target)) setLogin(false);
    });
  }

  const home = new URL('../', document.currentScript.src).pathname;
  const homePath = p => p === home || p === home + 'index.html';
  const samePage = p => p === location.pathname || (homePath(p) && homePath(location.pathname));
  const fragment = hash => {
    try {
      const value = decodeURIComponent(hash.replace(/^#/, ''));
      return value === 'community' ? 'transformations' : value;
    } catch { return ''; }
  };
  const setMenu = open => {
    if (!open) setLogin(false);
    nav.classList.toggle('open', !!open && !desktop.matches);
    const expanded = nav.classList.contains('open');
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Close menu' : 'Open menu');
  };
  function selectCurrent() {
    const current = fragment(location.hash);
    for (const link of nav.querySelectorAll('a[href]')) {
      const url = new URL(link.href);
      const isCurrentPage = samePage(url.pathname) || url.pathname === location.pathname + '.html';
      const isCurrent = url.origin === location.origin && isCurrentPage &&
        fragment(url.hash) === current && (url.hash || !current);
      if (isCurrent) link.setAttribute('aria-current', url.hash ? 'location' : 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function targetFor(id) {
    return id === 'top' || !id ? document.body : document.getElementById(id);
  }

  function align(id, focus = false) {
    const target = targetFor(id);
    if (!target) return false;
    if (focus && id && id !== 'top') {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({preventScroll: true});
    }
    // Measure at click time. Announcement and mobile header may wrap at any width.
    const offset = Math.ceil(header.getBoundingClientRect().height) + 12;
    const top = !id || id === 'top' ? 0 : Math.max(0, window.scrollY + target.getBoundingClientRect().top - offset);
    window.scrollTo({top, left: 0, behavior: 'instant'});
    selectCurrent();
    return true;
  }

  // During initial navigation from another page, the browser's native hash jump
  // can happen before prices, schedule and coach cards are rendered.
  let waitingForContent = document.body.dataset.page === 'exercises' ||
    document.body.dataset.page === 'about' || homePath(location.pathname);
  let pending = location.hash ? fragment(location.hash) : null;
  let frame = 0;
  function settle() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (pending !== null && fragment(location.hash) === pending) align(pending);
        if (!waitingForContent) pending = null;
      });
    });
  }
  function cancelPending() { pending = null; cancelAnimationFrame(frame); }

  toggle.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!nav.contains(event.target) && !toggle.contains(event.target)) setMenu(false);
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;
    const id = fragment(url.hash);
    const homeTop = homePath(location.pathname) && homePath(url.pathname) && !url.hash && !url.search;
    const localSection = samePage(url.pathname) && url.hash && id && targetFor(id) &&
      url.search === location.search;
    // Native route navigation is never prevented. It works with or without JS.
    if (!localSection && !homeTop) {
      if (nav.contains(link)) requestAnimationFrame(() => setMenu(false));
      return;
    }
    // A single click works even when the selected hash is already in the URL.
    event.preventDefault();
    setMenu(false);
    const next = url.pathname + url.search + url.hash;
    if (next !== location.pathname + location.search + location.hash) {
      history.pushState(null, '', next);
    }
    const destination = homeTop ? 'top' : id;
    align(destination, event.detail === 0);
    pending = waitingForContent ? destination : null;
    if (pending !== null && destination !== 'top') settle();
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && loginLinks && !loginLinks.hidden) {
      setLogin(false);
      loginToggle.focus();
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      setMenu(false);
      toggle.focus();
    }
    if (['PageDown','PageUp','ArrowDown','ArrowUp','Home','End',' '].includes(e.key) &&
        !e.target.closest('input,select,textarea,button')) cancelPending();
  });
  window.addEventListener('wheel', cancelPending, {passive:true});
  window.addEventListener('touchmove', cancelPending, {passive:true});
  desktop.addEventListener('change', () => setMenu(false));

  document.addEventListener('pf:content-ready', () => {
    waitingForContent = false;
    settle();
  });
  window.addEventListener('hashchange', () => {
    setMenu(false);
    selectCurrent();
    if (location.hash) { pending = fragment(location.hash); settle(); }
    else cancelPending();
  });
  window.addEventListener('popstate', () => {
    setMenu(false);
    selectCurrent();
    if (location.hash) { pending = fragment(location.hash); settle(); }
    else cancelPending();
  });
  window.addEventListener('pageshow', event => {
    setMenu(false);
    selectCurrent();
    if (event.persisted && location.hash) {
      pending = fragment(location.hash);
      settle();
    }
  });
  // Native fallback uses a live CSS offset, including responsive announcements.
  const measure = () => document.documentElement.style.setProperty('--header-height', Math.ceil(header.getBoundingClientRect().height) + 'px');
  measure();
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(header);
  else window.addEventListener('resize', measure, {passive:true});
  selectCurrent();
  if (pending !== null) settle();
})();
