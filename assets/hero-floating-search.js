(() => {
  const SELECTOR = '[data-hero-floating-search]';
  const MOBILE_BP = 989;
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  const lerp = (a, b, t) => a + (b - a) * t;

  const DEPTH = {
    foreground: { y: 22, scale: 0.016 },
    midground:  { y: 14, scale: 0.007 },
    background: { y: 7,  scale: 0 }
  };

  const TIGHTEN = 5;
  const LERP_RATE = 0.055;

  class HeroFloating {
    constructor(el) {
      this.el = el;
      this.items = [...el.querySelectorAll('.hero-floating-search__side [data-parallax-item]')];
      this.animate = el.dataset.enableAnimation === 'true';
      this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.mobile = matchMedia('(max-width:' + MOBILE_BP + 'px)').matches;
      this.target = 0.5;
      this.current = 0.5;
      this.ready = false;
      this.raf = null;
      this.io = null;

      this._onScroll = this._onScroll.bind(this);
      this._onResize = this._onResize.bind(this);
      this._frame = this._frame.bind(this);
    }

    init() {
      this._applyPadding();
      this._observe();

      if (!this.animate || this.reducedMotion) {
        this._showFlat();
        return;
      }

      addEventListener('resize', this._onResize, { passive: true });
      if (!this.mobile) {
        addEventListener('scroll', this._onScroll, { passive: true });
        this.raf = requestAnimationFrame(this._frame);
      }
    }

    _applyPadding() {
      const pt = this.el.dataset.paddingTop || '64';
      const pb = this.el.dataset.paddingBottom || '64';
      this.el.style.setProperty('--hero-padding-top', pt + 'px');
      this.el.style.setProperty('--hero-padding-bottom', pb + 'px');
    }

    _observe() {
      this.io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            this.el.classList.add('is-visible');
            setTimeout(() => {
              this.el.classList.add('is-parallax-ready');
              this.ready = true;
            }, 1400);
            this.io.disconnect();
            break;
          }
        }
      }, { threshold: 0.1 });
      this.io.observe(this.el);
    }

    _showFlat() {
      this.el.classList.add('is-visible', 'is-parallax-ready');
      this.ready = true;
      this._zero();
    }

    _onScroll() {
      const r = this.el.getBoundingClientRect();
      this.target = clamp((innerHeight - r.top) / (innerHeight + r.height), 0, 1);
    }

    _frame() {
      this.raf = requestAnimationFrame(this._frame);
      if (!this.ready || this.mobile) return;

      this.current = lerp(this.current, this.target, LERP_RATE);
      const c = (this.current - 0.5) * 2;
      const abs = Math.abs(c);

      for (let i = 0; i < this.items.length; i++) {
        const it = this.items[i];
        const d = DEPTH[it.dataset.depth] || DEPTH.midground;
        it.style.setProperty('--hero-ty', (c * d.y).toFixed(2) + 'px');
        it.style.setProperty('--hero-s', (1 + abs * d.scale).toFixed(4));
      }

      const t = abs * TIGHTEN;
      this.el.style.setProperty('--hero-tighten-top', t.toFixed(2) + 'px');
      // Keep row spacing consistent; don't compress rows toward each other.
      this.el.style.setProperty('--hero-tighten-bottom', t.toFixed(2) + 'px');
    }

    _onResize() {
      const was = this.mobile;
      this.mobile = matchMedia('(max-width:' + MOBILE_BP + 'px)').matches;
      if (!was && this.mobile) {
        removeEventListener('scroll', this._onScroll);
        if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
        this._zero();
      }
      if (was && !this.mobile && this.animate && !this.reducedMotion) {
        addEventListener('scroll', this._onScroll, { passive: true });
        this.raf = requestAnimationFrame(this._frame);
      }
    }

    _zero() {
      this.current = 0.5;
      this.target = 0.5;
      for (const it of this.items) {
        it.style.setProperty('--hero-ty', '0px');
        it.style.setProperty('--hero-s', '1');
      }
      this.el.style.setProperty('--hero-tighten-top', '0px');
      this.el.style.setProperty('--hero-tighten-bottom', '0px');
    }

    destroy() {
      if (this.io) this.io.disconnect();
      if (this.raf) cancelAnimationFrame(this.raf);
      removeEventListener('scroll', this._onScroll);
      removeEventListener('resize', this._onResize);
      this._zero();
    }
  }

  const map = new Map();
  function mount(scope) {
    (scope || document).querySelectorAll(SELECTOR).forEach((el) => {
      if (map.has(el)) return;
      const inst = new HeroFloating(el);
      map.set(el, inst);
      inst.init();
    });
  }
  function unmount(scope) {
    (scope || document).querySelectorAll(SELECTOR).forEach((el) => {
      const inst = map.get(el);
      if (inst) { inst.destroy(); map.delete(el); }
    });
  }
  document.addEventListener('DOMContentLoaded', () => mount());
  document.addEventListener('shopify:section:load', (e) => mount(e.target));
  document.addEventListener('shopify:section:unload', (e) => unmount(e.target));
  mount();
})();
