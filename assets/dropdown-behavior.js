/**
 * Shared dropdown / overlay behaviour: scroll-away close + reposition open location panels.
 * Consumers: search-bar (category + calendar), location-dropdown.
 */
(function () {
  'use strict';

  const SCROLL_CLOSE_RATIO = 0.2;

  function scrollCloseThresholdPx() {
    return Math.max(48, (window.innerHeight || 0) * SCROLL_CLOSE_RATIO);
  }

  /**
   * Close when document scroll moves more than threshold from baseline (now).
   * @returns {function} disarm — stop listening without calling onExceeded
   */
  function armScrollToClose(getIsStillOpen, onExceeded) {
    if (typeof getIsStillOpen !== 'function' || typeof onExceeded !== 'function') {
      return function disarmNoop() {};
    }
    const baseline = window.scrollY || window.pageYOffset || 0;
    const threshold = scrollCloseThresholdPx();
    const opts = { passive: true };
    function disarm() {
      window.removeEventListener('scroll', handler, opts);
    }
    function handler() {
      if (!getIsStillOpen()) {
        disarm();
        return;
      }
      if (Math.abs((window.scrollY || window.pageYOffset || 0) - baseline) >= threshold) {
        onExceeded();
        disarm();
      }
    }
    window.addEventListener('scroll', handler, opts);
    return disarm;
  }

  let overlayHookInstalled = false;
  function repositionOpenLocationDropdowns() {
    document.querySelectorAll('[data-location-dropdown].is-open').forEach((el) => {
      if (typeof el._sousReposition === 'function') el._sousReposition();
    });
  }

  function ensureOpenOverlayRepositionHook() {
    if (overlayHookInstalled) return;
    overlayHookInstalled = true;
    const opts = { passive: true };
    window.addEventListener('resize', repositionOpenLocationDropdowns, opts);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', repositionOpenLocationDropdowns, opts);
      vv.addEventListener('scroll', repositionOpenLocationDropdowns, opts);
    }
  }

  function focusInputNoScroll(el) {
    if (!el || typeof el.focus !== 'function') return;
    try {
      el.focus({ preventScroll: true });
    } catch (_e) {
      el.focus();
    }
    if (typeof el.select === 'function') {
      try {
        el.select();
      } catch (_e2) {
        /* ignore */
      }
    }
  }

  function syncMobileDrawerState() {
    const hasOpenDrawer =
      !!document.querySelector('[data-location-dropdown].is-open') ||
      !!document.querySelector('[data-search-bar-dropdown][open]') ||
      !!document.querySelector('[data-discovery-tab-list][aria-hidden="false"]') ||
      !!document.querySelector('[data-search-bar-calendar-popup]:not(.hidden)') ||
      !!document.querySelector('[data-discovery-calendar-popup]:not(.hidden)');
    document.documentElement.classList.toggle('sous-mobile-drawer-open', hasOpenDrawer);
    document.body.classList.toggle('sous-mobile-drawer-open', hasOpenDrawer);
  }

  window.SousDropdownBehavior = {
    armScrollToClose,
    ensureOpenOverlayRepositionHook,
    focusInputNoScroll,
    syncMobileDrawerState
  };
})();
