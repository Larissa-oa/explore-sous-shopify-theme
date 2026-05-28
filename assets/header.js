/**
 * Header: sticky behavior, scroll-top color swap (partners + homepage; same JS), non-sticky bar height.
 */
(function () {
  'use strict';

  var MIN_NAVBAR_HEIGHT_PX = 56;

  function setNavbarHeightPx(px) {
    var n = typeof px === 'number' ? px : parseInt(px, 10) || 0;
    document.documentElement.style.setProperty('--header-navbar-height', Math.max(n, MIN_NAVBAR_HEIGHT_PX) + 'px');
  }

  /* ---------- Sticky header (custom element) ---------- */
  class StickyHeader extends HTMLElement {
    connectedCallback() {
      this.header = document.querySelector('.section-header');
      this.headerBounds = {};
      this.currentScrollTop = 0;
      this.preventReveal = false;
      this.headerIsSticky = ['always', 'reduce-logo-size'].includes(this.getAttribute('data-sticky-type'));

      this.applyHeaderMetrics = () => {
        if (this.header) {
          document.documentElement.style.setProperty('--header-height', this.header.offsetHeight + 'px');
        }
        var navbar = this.querySelector('header.header');
        setNavbarHeightPx(navbar ? navbar.offsetHeight : 0);
      };
      this.applyHeaderMetrics();
      this._headerMetricsMq = window.matchMedia('(max-width: 990px)');
      this._headerMetricsMq.addEventListener('change', this.applyHeaderMetrics);
      window.addEventListener('resize', this.applyHeaderMetrics);

      if (this.headerIsSticky) this.header?.classList.add('shopify-section-header-sticky');
      this.header?.classList.add('header--scrolled-ready');

      this.onScroll = this.onScroll.bind(this);
      window.addEventListener('scroll', this.onScroll, { passive: true });
      this.addEventListener('preventHeaderReveal', () => (this.preventReveal = true));

      new IntersectionObserver(([e]) => {
        this.headerBounds = e.intersectionRect;
      }).observe(this.header);

      this.onScroll();
      requestAnimationFrame(() => requestAnimationFrame(() => this.classList.add('header--transitions-enabled')));
    }

    disconnectedCallback() {
      window.removeEventListener('scroll', this.onScroll);
      window.removeEventListener('resize', this.applyHeaderMetrics);
      this._headerMetricsMq?.removeEventListener('change', this.applyHeaderMetrics);
    }

    onScroll() {
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
      if (this.querySelector('predictive-search')?.isOpen) return;

      this.classList.toggle('header--scrolled', scrollTop > 30);

      const b = this.headerBounds || {};
      if (scrollTop > (b.bottom ?? 0)) {
        this.header?.classList.add('scrolled-past-header');
        if (scrollTop > this.currentScrollTop) this.hide();
        else if (scrollTop < this.currentScrollTop && !this.preventReveal) this.reveal();
      } else if (scrollTop <= (b.top ?? 0)) {
        this.header?.classList.remove('scrolled-past-header');
        if (!this.headerIsSticky) this.reset();
      }
      this.currentScrollTop = scrollTop;
    }

    hide() {
      if (!this.headerIsSticky) this.header?.classList.add('shopify-section-header-hidden', 'shopify-section-header-sticky');
      this.closeAll();
    }
    reveal() {
      if (!this.headerIsSticky)
        this.header?.classList.add('shopify-section-header-sticky', 'animate'), this.header?.classList.remove('shopify-section-header-hidden');
    }
    reset() {
      this.header?.classList.remove('shopify-section-header-hidden', 'shopify-section-header-sticky', 'animate');
    }
    closeAll() {
      this.querySelectorAll('header-menu').forEach((d) => d.close?.());
      this.querySelector('details-modal')?.close?.(false);
    }
  }

  if (!customElements.get('sticky-header')) {
    customElements.define('sticky-header', StickyHeader);
  }

  /* ---------- Non-sticky header: CSS var --header-navbar-height ---------- */
  function initNonStickyNavbarHeight() {
    const wrapper = document.querySelector('div.header-wrapper');
    if (!wrapper) return;

    function apply() {
      var nav = document.querySelector('.header-wrapper header.header');
      if (nav) setNavbarHeightPx(nav.offsetHeight);
    }
    apply();
    window.addEventListener('resize', apply);
  }

  function mirrorBreadcrumbScheme() {
    const bar = document.querySelector('.section-header .header-wrapper');
    const crumb = document.querySelector('.section-header .section-header__breadcrumb');
    if (!bar || !crumb) return;
    let scheme = null;
    bar.classList.forEach((c) => {
      if (/^color-scheme-/.test(c)) scheme = c;
    });
    if (!scheme) return;
    const remove = [];
    crumb.classList.forEach((c) => {
      if (/^color-scheme-/.test(c)) remove.push(c);
    });
    remove.forEach((c) => crumb.classList.remove(c));
    crumb.classList.add(scheme);
  }

  /* ---------- Partners + homepage: bar color swap; mega menu / drawer → default scheme ---------- */
  function initPartnersScroll() {
    const THRESHOLD_VH = 0.3;

    const bar = document.querySelector('.header-wrapper.header-wrapper--partners-scroll');
    if (!bar) return;

    const h0 = bar.dataset.defaultColorClass;
    const h1 = bar.dataset.partnersColorClass;
    const scrollEndMode = bar.dataset.headerScrollEnd;

    function stripSchemes(el) {
      const toStrip = Array.from(el.classList).filter((c) => /^color-scheme-/.test(c));
      toStrip.forEach((c) => el.classList.remove(c));
      return toStrip.length > 0;
    }

    function setScheme(el, cls, force) {
      if (!cls) return;
      const had = stripSchemes(el);
      if (had || force) el.classList.add(cls);
    }

    function atPartnersScrollTop() {
      const y = window.scrollY || document.documentElement.scrollTop || 0;
      return y < window.innerHeight * THRESHOLD_VH;
    }

    /** Homepage: stay on alt scheme until Hero floating search has fully scrolled past the top of the viewport. */
    function heroFloatingSearchStillOnScreen() {
      const hero = document.querySelector('[data-hero-floating-search]');
      if (!hero) return false;
      return hero.getBoundingClientRect().bottom > 0;
    }

    function megaOrDrawerOpen() {
      return !!(
        bar.querySelector('details.mega-menu[open]') || bar.querySelector('#Details-menu-drawer-container[open]')
      );
    }

    function useAltBarColor() {
      if (megaOrDrawerOpen()) return false;
      if (scrollEndMode === 'hero') return heroFloatingSearchStillOnScreen();
      return atPartnersScrollTop();
    }

    function update() {
      const alt = useAltBarColor();
      bar.classList.toggle('header-wrapper--partners-scheme', alt);
      setScheme(bar, alt ? h1 : h0, true);
      mirrorBreadcrumbScheme();
    }

    let raf = 0;
    function onMove() {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        update();
      });
    }

    function onDetailsToggle(ev) {
      const t = ev.target;
      if (!(t instanceof HTMLDetailsElement)) return;
      if (!t.matches('details.mega-menu, #Details-menu-drawer-container')) return;
      onMove();
    }

    update();
    window.addEventListener('scroll', onMove, { passive: true });
    window.addEventListener('resize', onMove);
    bar.addEventListener('toggle', onDetailsToggle, true);
  }

  /* ---------- Breadcrumb: hide after 10vh scroll down, show after 10vh scroll up (not inside sticky header) ---------- */
  function initBreadcrumbScroll() {
    const wrap = document.querySelector('.section-header .section-header__breadcrumb');
    if (!wrap) return;

    const HIDDEN = 'section-header__breadcrumb--hidden';
    function setHidden(on) {
      if (wrap.classList.contains(HIDDEN) === on) return;
      if (!on) mirrorBreadcrumbScheme();
      wrap.classList.toggle(HIDDEN, on);
    }

    let lastY = window.pageYOffset || document.documentElement.scrollTop || 0;
    let downAcc = 0;
    let upAcc = 0;
    if (lastY >= window.innerHeight * 0.1) setHidden(true);

    function onScroll() {
      const y = window.pageYOffset || document.documentElement.scrollTop || 0;
      const dy = y - lastY;
      lastY = y;
      const threshold = window.innerHeight * 0.1;

      if (y < threshold) {
        setHidden(false);
        downAcc = upAcc = 0;
        return;
      }

      if (dy > 0) {
        downAcc += dy;
        upAcc = 0;
        if (downAcc >= threshold) {
          setHidden(true);
          downAcc = 0;
        }
      } else if (dy < 0) {
        upAcc += -dy;
        downAcc = 0;
        if (upAcc >= threshold) {
          setHidden(false);
          upAcc = 0;
        }
      }
    }

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
  }

  initNonStickyNavbarHeight();
  initPartnersScroll();
  initBreadcrumbScroll();
})();
