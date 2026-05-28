/**
 * Discovery controller for tabs, filters, pagination, date/location, and map.
 */
(function () {
  'use strict';

  const $ = (el, sel) => el?.querySelector(sel) ?? null;
  const $$ = (el, sel) => (el ? Array.from(el.querySelectorAll(sel)) : []);

  // Keep hidden and aria-hidden in sync.
  const setVisible = (el, visible) => {
    if (!el) return;
    el.hidden = !visible;
    el.setAttribute('aria-hidden', !visible);
  };

  // Keep pressed and expanded in sync.
  const setExpanded = (el, expanded) => {
    if (!el) return;
    el.setAttribute('aria-pressed', expanded);
    el.setAttribute('aria-expanded', expanded);
  };

  /**
   * Move focus before hiding a subtree with aria-hidden, per WAI-ARIA (no focused node inside hidden region).
   */
  const focusOutsideBeforeHide = (trapEl, fallbackFocusEl) => {
    try {
      const ae = document.activeElement;
      if (!trapEl || !ae || !trapEl.contains(ae)) return;
      if (fallbackFocusEl && typeof fallbackFocusEl.focus === 'function' && !fallbackFocusEl.hidden) {
        fallbackFocusEl.focus({ preventScroll: true });
      } else if (typeof ae.blur === 'function') {
        ae.blur();
      }
    } catch (e) { /* ignore cross-origin or stale nodes */ }
  };

  /** Close category dropdown (tab list) — used by outside click, filters, map, SousPopups. */
  const closeCategoryDropdownInRoot = (root) => {
    if (!root) return;
    const list = root.querySelector('[data-discovery-tab-list]');
    const trg = root.querySelector('[data-discovery-type-trigger]');
    if (list) {
      focusOutsideBeforeHide(list, trg);
      list.style.display = 'none';
      list.setAttribute('aria-hidden', 'true');
    }
    if (trg) setExpanded(trg, false);
    if (window.SousDropdownBehavior?.syncMobileDrawerState) {
      window.SousDropdownBehavior.syncMobileDrawerState();
    }
  };

  const syncDiscoveryMapBodyClass = () => {
    const anyMapPanelActive = Array.from(document.querySelectorAll('[data-discovery-panel].is-active'))
      .some((panel) => {
        const name = panel.getAttribute('data-discovery-panel');
        return name === 'pickup' || name === 'dinein';
      });
    document.body.classList.toggle('discovery-view-map', anyMapPanelActive);
  };

  const setAddressExpanded = (toggleEl, expanded) => {
    const addressEl = toggleEl?.closest('.discovery-vendor-card__address');
    if (!toggleEl || !addressEl) return;
    addressEl.classList.toggle('discovery-vendor-card__address--expanded', expanded);
    toggleEl.setAttribute('aria-expanded', expanded);
    toggleEl.setAttribute('title', expanded ? 'Show less' : 'Show more address');
  };

  /**
   * URL → panel id. Shopify Liquid often cannot read query params (request.query_string is nil),
   * so SSR defaults menubox; this matches the browser address bar for client-side panel sync.
   */
  const initialViewFromUrl = () => {
    const params = new URLSearchParams(window.location.search || '');
    const type = (params.get('type') || '').toLowerCase();
    const offering = (params.get('offering') || '').toLowerCase();
    if (type === 'pickup') return 'pickup';
    if (type === 'dinein') return 'dinein';
    if (type === 'privatechef') return 'privatechef';
    if (type === 'delivery' && offering === 'shop') return 'delivery-shop';
    if (!type && offering === 'shop') return 'delivery-shop';
    return 'delivery-menubox';
  };

  const applyInitialUrlView = (root) => {
    if (!root) return;
    const view = initialViewFromUrl();
    const showDate = view === 'delivery-menubox' || view === 'delivery-shop' || view === 'privatechef';
    const typeLabelMap = {
      'delivery-menubox': 'delivery',
      'delivery-shop': 'delivery',
      pickup: 'pickup',
      dinein: 'dinein',
      privatechef: 'privatechef',
    };

    $$(root, '[data-discovery-panel]').forEach((panel) => {
      const match = panel.getAttribute('data-discovery-panel') === view;
      panel.classList.toggle('is-active', match);
      panel.hidden = !match;
    });

    $$(root, '.discovery__tab[data-discovery-view]').forEach((tab) => {
      const tabView = tab.getAttribute('data-discovery-view');
      const active = (typeLabelMap[tabView] || tabView) === (typeLabelMap[view] || view);
      tab.classList.toggle('is-active', !!active);
    });

    const triggerLabel = $(root, '[data-discovery-trigger-label]');
    const activeTab = $(root, '.discovery__tab.is-active');
    if (triggerLabel && activeTab) triggerLabel.textContent = activeTab.textContent.trim();

    const dateWrap = $(root, '[data-discovery-date-wrap]');
    const locationWrap = $(root, '[data-discovery-location-wrap]');
    dateWrap?.classList.toggle('is-hidden', !showDate);
    locationWrap?.classList.toggle('is-hidden', showDate);

    $$(root, '[data-discovery-filter-offerings]').forEach((group) => {
      $$(group, '.discovery__filters-option[data-discovery-view]').forEach((btn) => {
        const match = btn.getAttribute('data-discovery-view') === view;
        btn.classList.toggle('is-active', match);
      });
    });
  };

  class Discovery {
    constructor(container) {
      this.container     = container;
      this.currentView   = 'delivery-menubox';
      this.currentType   = 'delivery';
      this.maps          = {};
      this.panelState    = {};
      this.locationCoords = {};
      this.datePicker    = null;
      this.mapOverlayOpen  = false;
      this.mapOverlayPanel = null;
      this._dateInp = null;
      this._locInp  = null;
      this.sectionId = container?.getAttribute('data-section-id') || '';
    }

    getPanelName(panelEl) {
      return panelEl?.getAttribute('data-discovery-panel') || '';
    }

    getPanelState(panelOrName) {
      const panelName = typeof panelOrName === 'string' ? panelOrName : this.getPanelName(panelOrName);
      if (!panelName) return {};
      if (!this.panelState[panelName]) {
        this.panelState[panelName] = {
          sidebar: {},
          dataHydration: { loading: false, loadedAll: false, promise: null, currentPage: 1 },
        };
      }
      return this.panelState[panelName];
    }

    isDeliveryView(viewName = this.currentView) {
      return String(viewName || '').startsWith('delivery');
    }

    setLocationCoords(panelName, coords) {
      if (!panelName) return;
      if (coords && typeof coords.lat === 'number' && typeof coords.lng === 'number') {
        this.locationCoords[panelName] = { lat: coords.lat, lng: coords.lng };
      } else {
        delete this.locationCoords[panelName];
      }
    }

    getLocationCoords(panelName) {
      if (!panelName) return null;
      return this.locationCoords[panelName] || null;
    }

    recomputePanel(panelOrName, opts = {}) {
      const panel = typeof panelOrName === 'string'
        ? this.container.querySelector(`[data-discovery-panel="${panelOrName}"]`)
        : panelOrName;
      if (!panel || !window.DiscoveryGrid?.recomputeAndRender) return;
      const panelName = this.getPanelName(panel);

      if (!opts.skipDataEnsure && this.shouldHydratePanelData(panel, opts)) {
        // Update counts + grid from already-loaded rows immediately; hydration fills the rest in parallel.
        window.DiscoveryGrid.recomputeAndRender(this, panel, Object.assign({}, opts, {
          skipDataEnsure: true,
          skipCountUpdate: false,
        }));

        const afterHydrate = () =>
          this.recomputePanel(panelName, Object.assign({}, opts, { skipDataEnsure: true }));
        this.ensurePanelDataHydrated(panelName).then(afterHydrate).catch(afterHydrate);
        return;
      }
      window.DiscoveryGrid.recomputeAndRender(this, panel, opts);
    }

    shouldHydratePanelData(panel, opts = {}) {
      const panelName = this.getPanelName(panel);
      if (!(panelName === 'delivery-menubox' || panelName === 'delivery-shop' || panelName === 'privatechef')) {
        return false;
      }
      const state = this.getPanelState(panelName);
      if (state.dataHydration?.loadedAll || state.dataHydration?.loading) return false;

      const grid = panel.querySelector('[data-discovery-grid]');
      if (!grid) return false;
      const total = parseInt(panel.getAttribute('data-discovery-total') || '0', 10);
      if (!total) return false;
      const rendered = grid.querySelectorAll('li').length;
      if (rendered >= total) return false;

      const hasDate = !!(this.selectedDate && window.DiscoveryFilter?.panelUsesDateFilter?.(panelName));
      const hasSidebar = this.isFilterStateActive(state.sidebar || {});
      return hasDate || hasSidebar || !!opts.forceHydrate;
    }

    buildHydrationUrl(panelName, page) {
      const params = new URLSearchParams(window.location.search || '');
      params.set('section_id', this.sectionId);
      params.set('page', String(page));
      if (panelName === 'delivery-shop') {
        params.set('type', 'delivery');
        params.set('offering', 'shop');
      } else if (panelName === 'privatechef') {
        params.set('type', 'privatechef');
        params.delete('offering');
      } else {
        params.set('type', 'delivery');
        params.delete('offering');
      }
      return `${window.location.pathname}?${params.toString()}`;
    }

    async fetchPanelPageItems(panelName, page) {
      const url = this.buildHydrationUrl(panelName, page);
      const response = await fetch(url, { credentials: 'same-origin' });
      if (!response.ok) {
        throw new Error(`Failed to fetch discovery panel page ${page}`);
      }
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const remotePanel = doc.querySelector(`[data-discovery-panel="${panelName}"]`);
      const remoteGrid = remotePanel?.querySelector('[data-discovery-grid]');
      return remoteGrid ? Array.from(remoteGrid.querySelectorAll('li')) : [];
    }

    async ensurePanelDataHydrated(panelOrName) {
      const panel = typeof panelOrName === 'string'
        ? this.container.querySelector(`[data-discovery-panel="${panelOrName}"]`)
        : panelOrName;
      if (!panel) return;
      const panelName = this.getPanelName(panel);
      const state = this.getPanelState(panelName);
      const dataState = state.dataHydration || (state.dataHydration = { loading: false, loadedAll: false, promise: null, currentPage: 1 });
      if (dataState.loadedAll) return;
      if (dataState.promise) return dataState.promise;

      const grid = panel.querySelector('[data-discovery-grid]');
      if (!grid) {
        dataState.loadedAll = true;
        return;
      }

      const total = parseInt(panel.getAttribute('data-discovery-total') || '0', 10);
      const pageSize = parseInt(panel.getAttribute('data-discovery-server-page-size') || '24', 10);
      if (!total || pageSize <= 0) {
        dataState.loadedAll = true;
        return;
      }

      if (grid.querySelectorAll('li').length >= total) {
        dataState.loadedAll = true;
        return;
      }

      dataState.loading = true;
      dataState.promise = (async () => {
        const existing = new Set(
          Array.from(grid.querySelectorAll('li[data-product-id]'))
            .map((el) => String(el.getAttribute('data-product-id') || '').trim())
            .filter(Boolean)
        );

        let startPage = Math.max(2, dataState.currentPage + 1);
        const maxPages = Math.ceil(total / pageSize);
        const BATCH = 8;

        while (startPage <= maxPages) {
          const endPage = Math.min(startPage + BATCH - 1, maxPages);
          const pageNums = [];
          for (let p = startPage; p <= endPage; p++) pageNums.push(p);

          const results = await Promise.all(
            pageNums.map((p) => this.fetchPanelPageItems(panelName, p))
          );

          let batchAppended = 0;
          pageNums.forEach((page, idx) => {
            const newItems = results[idx];
            if (!newItems.length) return;
            newItems.forEach((item) => {
              const pid = String(item.getAttribute('data-product-id') || '').trim();
              if (pid && existing.has(pid)) return;
              if (pid) existing.add(pid);
              item.style.display = 'none';
              grid.appendChild(item);
              batchAppended += 1;
            });
            dataState.currentPage = Math.max(dataState.currentPage, page);
          });

          if (!batchAppended) break;
          if (grid.querySelectorAll('li').length >= total) break;
          startPage = endPage + 1;
        }

        dataState.loadedAll = grid.querySelectorAll('li').length >= total || dataState.currentPage >= maxPages;
      })()
        .finally(() => {
          dataState.loading = false;
          dataState.promise = null;
        });

      return dataState.promise;
    }

    /* ------------------------------------------------------------------ */
    /* Cached input accessors                                               */
    /* ------------------------------------------------------------------ */

    // Cache input, but recover when node is replaced/removed.
    get dateInput() {
      if (!this._dateInp?.isConnected)
        this._dateInp = $(this.container, '[data-discovery-date-input]')
          ?? document.querySelector('[data-discovery] [data-discovery-date-input]');
      return this._dateInp;
    }

    get locationInput() {
      if (!this._locInp?.isConnected)
        this._locInp = $(this.container, '[data-discovery-location-input]')
          ?? document.querySelector('[data-discovery] [data-discovery-location-input]');
      return this._locInp;
    }

    get selectedDate()     { return (this.dateInput?.value     || '').trim().slice(0, 10); }
    get selectedLocation() { return (this.locationInput?.value || '').trim().toLowerCase(); }

    clearDateInput(push = true) {
      const inp = this.dateInput;
      if (!inp) return;
      inp.value = '';
      inp.closest('.discovery__field')?.classList.remove('has-value');
      const ph = $(this.container, '[data-discovery-date-placeholder]');
      const disp = $(this.container, '[data-discovery-date-display]');
      if (ph) ph.removeAttribute('hidden');
      if (disp) { disp.textContent = ''; disp.hidden = true; }
      if (push) this.pushUrl();
    }

    clearLocationInput(push = true) {
      const inp = this.locationInput;
      if (!inp) return;
      inp.value = '';
      inp.closest('.discovery__field')?.classList.remove('has-value');
      this.setLocationCoords('pickup', null);
      this.setLocationCoords('dinein', null);
      if (push) this.pushUrl();
    }

    closeCategoryDropdown() {
      closeCategoryDropdownInRoot(this.container);
    }

    /* ------------------------------------------------------------------ */
    /* Init                                                                 */
    /* ------------------------------------------------------------------ */

    /** Init in three phases: sync, rAF, then idle. */
    init() {
      try {
        this.parseUrl();
        this.showPanel(this.currentView);
        this.updateTabs(this.currentView);
        this.toggleDateLocation();

        requestAnimationFrame(() => {
          try {
            this.bindClicks();
            this.bindCategoryDropdownDismiss();
            this.bindDateLocationForInit();
            this.bindLoadMore();
            this.bindFilterOptionLayout();
            this.bindPriceSliders();
            this.updateMapFab();
            this.updateFiltersActive();
            this.updateSecondaryFilterButton();
            const _p = this.container.querySelector('[data-discovery-panel].is-active');
            this.updateFilterHeaderBtns(_p?.querySelector('[data-discovery-filter-form]'));
            const hydrate = window.DiscoveryDateLocation?.hydrateLocationCoordsFromInput
              ? window.DiscoveryDateLocation.hydrateLocationCoordsFromInput(this)
              : Promise.resolve();
            Promise.resolve(hydrate).finally(() => this.applyInitialFilters());
          } catch (e) { /* ignore */ }

          const whenIdle = window.requestIdleCallback || ((fn) => setTimeout(fn, 150));
          whenIdle(() => {
            try { this.bindDatePicker(); this.bindMapFab(); }
            catch (e) { /* ignore */ }
          });
        });

        let _resizeTimer;
        window.addEventListener('resize', () => {
          clearTimeout(_resizeTimer);
          _resizeTimer = setTimeout(() => {
            this.updateMapFab();
            this.updateSecondaryFilterButton();
            const panel = this.container.querySelector(`[data-discovery-panel="${this.currentView}"]`);
            if (panel?.querySelector('.is-filters-open')) {
              const m = panel.querySelector('[data-discovery-filter-form]')?.getAttribute('data-discovery-filters-mode');
              this.applyFilterSplitMode(panel, m === 'cuisine' ? 'cuisine' : m === 'kitchen-type' ? 'kitchen-type' : 'more');
            }
          }, 100);
        });
      } catch (e) { /* ignore */ }
    }

    /* ------------------------------------------------------------------ */
    /* URL                                                                  */
    /* ------------------------------------------------------------------ */

    /** Read URL params and initialize view + inputs. */
    parseUrl() {
      const params   = new URLSearchParams(window.location.search);
      const type     = (params.get('type')     || '').toLowerCase();
      const offering = (params.get('offering') || '').toLowerCase();
      const dateVal  = params.get('date')     || '';
      const locVal   = params.get('location') || '';

      if      (type === 'pickup')      this.currentView = 'pickup';
      else if (type === 'dinein')      this.currentView = 'dinein';
      else if (type === 'privatechef') this.currentView = 'privatechef';
      else if (type === 'delivery')    this.currentView = offering === 'shop' ? 'delivery-shop' : 'delivery-menubox';
      else if (!type && offering === 'shop') this.currentView = 'delivery-shop';
      this.currentType = this.isDeliveryView(this.currentView) ? 'delivery' : this.currentView;

      if (this.dateInput && dateVal) {
        this.dateInput.value = dateVal;
        this.dateInput.closest('.discovery__field')?.classList.add('has-value');
        const ph = $(this.container, '[data-discovery-date-placeholder]');
        const disp = $(this.container, '[data-discovery-date-display]');
        if (ph) ph.setAttribute('hidden', '');
        if (disp) { disp.textContent = this.formatDateDisplay(dateVal); disp.hidden = false; }
      }
      if (this.locationInput && locVal) {
        this.locationInput.value = locVal;
        const locField = this.locationInput.closest('.discovery__field');
        if (locField) locField.classList.add('has-value');
      }

      ['delivery-menubox', 'delivery-shop', 'privatechef', 'pickup', 'dinein'].forEach((panelName) => {
        const panel = this.container.querySelector(`[data-discovery-panel="${panelName}"]`);
        const form = panel?.querySelector('[data-discovery-filter-form]');
        if (form && window.DiscoveryFilter?.getFilterState) {
          this.getPanelState(panelName).sidebar = window.DiscoveryFilter.getFilterState(form);
        }
      });
    }

    /** Write current state to URL via replaceState. */
    pushUrl() {
      const params = new URLSearchParams(window.location.search);
      if (this.currentView === 'delivery-shop') {
        params.set('type', 'delivery');
        params.set('offering', 'shop');
      } else {
        params.delete('offering');
        this.currentView !== 'delivery-menubox'
          ? params.set('type', this.currentView)
          : params.delete('type');
      }
      const dateVal = (this.dateInput?.value || '').trim();
      const locVal  = (this.locationInput?.value || '').trim();
      dateVal ? params.set('date', dateVal.slice(0, 10)) : params.delete('date');
      locVal  ? params.set('location', locVal)           : params.delete('location');
      const qs = params.toString();
      const next = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
      window.history.replaceState({}, '', next);
    }

    /* ------------------------------------------------------------------ */
    /* Clicks                                                               */
    /* ------------------------------------------------------------------ */

    /** Main delegated click handler. */
    bindClicks() {
      this.container.addEventListener('click', (e) => {
        const t = e.target;

        const tab = t.closest('a.discovery__tab[data-discovery-view]');
        if (tab) {
          this.closeCategoryDropdown();
          return;
        }

        const typeTrg = t.closest('[data-discovery-type-trigger]');
        if (typeTrg) {
          e.preventDefault();
          const list = $(this.container, '[data-discovery-tab-list]');
          if (list) {
            const open = typeTrg.getAttribute('aria-expanded') === 'true';
            setExpanded(typeTrg, !open);
            list.setAttribute('aria-hidden', open);
            list.style.display = open ? 'none' : '';
            if (!open && window.SousPopups) window.SousPopups.open('category-discovery');
            if (window.SousDropdownBehavior?.syncMobileDrawerState) {
              window.SousDropdownBehavior.syncMobileDrawerState();
            }
          }
          return;
        }

        const tabOverlay = t.closest('[data-discovery-tab-overlay]');
        if (tabOverlay) {
          e.preventDefault();
          this.closeCategoryDropdown();
          return;
        }

        const tabClose = t.closest('[data-discovery-tab-close]');
        if (tabClose) {
          e.preventDefault();
          this.closeCategoryDropdown();
          return;
        }

        const headerFilterBtn = t.closest('[data-discovery-header-open-filters]');
        if (headerFilterBtn) {
          e.preventDefault();
          const panel = $(this.container, `[data-discovery-panel="${this.currentView}"]`);
          if (!panel?.querySelector('[data-discovery-filters-sidebar]')) return;
          this.setFilterSidebar(panel, true, 'more');
          return;
        }
        const headerSecondaryBtn = t.closest('[data-discovery-header-open-secondary]');
        if (headerSecondaryBtn) {
          e.preventDefault();
          const panel = $(this.container, `[data-discovery-panel="${this.currentView}"]`);
          if (!panel?.querySelector('[data-discovery-filters-sidebar]')) return;
          this.setFilterSidebar(panel, true, this.secondaryFilterMode());
          return;
        }

        const back  = t.closest('[data-discovery-filters-backdrop]');
        const close = t.closest('[data-discovery-filters-close]');
        if (back || close) {
          e.preventDefault();
          const panel = (back || close).closest('[data-discovery-panel]');
          if (panel) this.setFilterSidebar(panel, false);
          return;
        }

        if (t.closest('[data-discovery-geolocate]')) { e.preventDefault(); this.handleGeolocate(); return; }

        if (t.closest('[data-discovery-reset-date]')) {
          e.preventDefault();
          this.clearDateInput(true);
          this.applyDateLocationFilter();
          this.datePicker?.close?.();
          return;
        }

        if (t.closest('[data-discovery-reset-location]')) {
          e.preventDefault();
          this.clearLocationInput(true);
          this.applyDateLocationFilter();
          return;
        }

        const loadBtn = t.closest('[data-discovery-load-more] button');
        if (loadBtn) { e.preventDefault(); this.handleLoadMore(loadBtn.closest('[data-discovery-load-more]')); return; }

        const addressToggle = t.closest('[data-discovery-address-toggle]');
        if (addressToggle) {
          e.preventDefault();
          const addressEl = addressToggle.closest('.discovery-vendor-card__address');
          const expanded = !addressEl?.classList.contains('discovery-vendor-card__address--expanded');
          setAddressExpanded(addressToggle, !!expanded);
          return;
        }

        const apply = t.closest('[data-discovery-filter-apply]');
        const clear = t.closest('[data-discovery-filter-clear]');
        if (apply || clear) {
          e.preventDefault();
          const form    = (apply || clear).closest('[data-discovery-filter-form]');
          const panelEl = form?.closest('[data-discovery-panel]');
          if (form && panelEl) apply ? this.applyFilters(panelEl, form) : this.clearFilters(panelEl, form);
        }
      });

      this.container.addEventListener('keydown', (e) => {
        const addressToggle = e.target.closest('[data-discovery-address-toggle]');
        if (!addressToggle || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        const addressEl = addressToggle.closest('.discovery-vendor-card__address');
        const expanded = !addressEl?.classList.contains('discovery-vendor-card__address--expanded');
        setAddressExpanded(addressToggle, !!expanded);
      });
    }

    /** Outside click + Escape close category dropdown (tab list). */
    bindCategoryDropdownDismiss() {
      this._onDocClickCategory = (e) => {
        const wrap = $(this.container, '[data-discovery-tabs-dropdown]');
        const list = $(this.container, '[data-discovery-tab-list]');
        if (!wrap || !list || list.getAttribute('aria-hidden') === 'true') return;
        if (wrap.contains(e.target)) return;
        this.closeCategoryDropdown();
      };
      this._onDocKeydownCategory = (e) => {
        if (e.key !== 'Escape') return;
        const list = $(this.container, '[data-discovery-tab-list]');
        if (!list || list.getAttribute('aria-hidden') === 'true') return;
        this.closeCategoryDropdown();
      };
      document.addEventListener('click', this._onDocClickCategory);
      document.addEventListener('keydown', this._onDocKeydownCategory);
    }

    /* ------------------------------------------------------------------ */
    /* Filter sidebar                                                       */
    /* ------------------------------------------------------------------ */

    /** Desktop: split cuisine (menubox) or kitchen (privatechef) vs more. */
    secondaryFilterMode() {
      const v = this.currentView;
      if (v === 'delivery-menubox') return 'cuisine';
      if (v === 'privatechef') return 'kitchen-type';
      if (v === 'pickup' || v === 'dinein') return 'cuisine';
      return 'more';
    }

    applyFilterSplitMode(panel, mode) {
      const sidebar = panel.querySelector('[data-discovery-filters-sidebar]');
      const form = sidebar?.querySelector('[data-discovery-filter-form]');
      const inner = sidebar?.querySelector('[data-discovery-filters-split-inner]');
      const moreEl = sidebar?.querySelector('[data-discovery-filters-title-more]');
      const secEl = sidebar?.querySelector('[data-discovery-filters-title-secondary]');
      const reset = () => {
        form?.removeAttribute('data-discovery-filters-mode');
        inner?.removeAttribute('data-discovery-filters-mode');
        if (moreEl && secEl) { moreEl.hidden = false; secEl.hidden = true; }
      };
      if (!form || mode === null) { reset(); return; }
      if (!window.matchMedia('(min-width: 750px)').matches) { reset(); return; }
      const hasCuisine = !!form.querySelector('[data-discovery-filter-section="cuisine"]');
      const hasKitchen = !!form.querySelector('[data-discovery-filter-section="kitchen-type"]');
      if (!hasCuisine && !hasKitchen) { reset(); return; }
      let m = 'more';
      if (mode === 'cuisine' && hasCuisine) m = 'cuisine';
      else if (mode === 'kitchen-type' && hasKitchen) m = 'kitchen-type';
      else if (mode === 'more') m = 'more';
      form.setAttribute('data-discovery-filters-mode', m);
      if (inner) inner.setAttribute('data-discovery-filters-mode', m);
      if (moreEl && secEl) {
        const showSec = m === 'cuisine' || m === 'kitchen-type';
        moreEl.hidden = showSec;
        secEl.hidden = !showSec;
      }
    }

    setFilterSidebar(panel, open, mode) {
      const layout   = panel.querySelector('[data-discovery-panel-layout]');
      const sidebar  = panel.querySelector('[data-discovery-filters-sidebar]');
      const backdrop = panel.querySelector('[data-discovery-filters-backdrop]');
      if (!layout || !sidebar) return;
      if (open) this.closeCategoryDropdown();
      if (open) this.applyFilterSplitMode(panel, mode ?? 'more');
      else this.applyFilterSplitMode(panel, null);
      layout.classList.toggle('is-filters-open', open);
      if (!open) {
        const moreBtn = $(this.container, '[data-discovery-more-filters]');
        const secBtn  = $(this.container, '[data-discovery-header-open-secondary]');
        const fallback = secBtn && !secBtn.hidden ? secBtn : moreBtn;
        focusOutsideBeforeHide(sidebar, fallback || moreBtn);
      }
      setVisible(sidebar, open);
      setVisible(backdrop, open);
      this.setFiltersOpen(open);
    }

    updateSecondaryFilterButton() {
      const btn = $(this.container, '[data-discovery-secondary-filters]');
      if (!btn) return;
      const desktop = window.matchMedia('(min-width: 750px)').matches;
      const v = this.currentView;
      const panel = this.container.querySelector(`[data-discovery-panel="${v}"]`);
      const form = panel?.querySelector('[data-discovery-filter-form]');
      const hasSplit = !!(form?.querySelector('[data-discovery-filter-section="cuisine"], [data-discovery-filter-section="kitchen-type"]'));
      const eligible =
        v === 'delivery-menubox' || v === 'privatechef' || v === 'pickup' || v === 'dinein';
      btn.hidden = !desktop || !eligible || !hasSplit;
      const lbM = btn.querySelector('[data-discovery-secondary-label-menubox]');
      const lbP = btn.querySelector('[data-discovery-secondary-label-privatechef]');
      if (lbM) {
        lbM.hidden = !(v === 'delivery-menubox' || v === 'pickup' || v === 'dinein');
      }
      if (lbP) lbP.hidden = v !== 'privatechef';
    }

    /** Lock body scroll on mobile while filters are open. */
    setFiltersOpen(open) {
      const { documentElement: html, body } = document;
      if (open) {
        html.classList.add('discovery-filters-open');
        body.classList.add('discovery-filters-open');
        if (this.isMobileFilters()) body.style.top = `-${window.scrollY || 0}px`;
      } else {
        const scrollY = this.isMobileFilters() && body.style.top
          ? Math.abs(parseInt(body.style.top, 10)) || 0 : 0;
        body.style.top = '';
        html.classList.remove('discovery-filters-open');
        body.classList.remove('discovery-filters-open');
        if (scrollY) window.scrollTo(0, scrollY);
      }
    }

    /* ------------------------------------------------------------------ */
    /* Filter logic                                                         */
    /* ------------------------------------------------------------------ */

    // Filter logic lives in discovery-filter.js.
    getFilterState(form)             { return window.DiscoveryFilter.getFilterState(form); }
    isFilterStateActive(state)       { return window.DiscoveryFilter.isFilterStateActive(state); }

    applyFilters(panel, form) {
      const panelName = this.getPanelName(panel);
      this.getPanelState(panelName).sidebar = this.getFilterState(form);
      this.recomputePanel(panel, { resetShown: true, closeSidebar: true });
    }

    clearFilters(panel, form) {
      if (window.DiscoveryGrid?.clearFilters) {
        window.DiscoveryGrid.clearFilters(this, panel, form);
      }
    }

    refreshGridCounts(panel, grid, visibleCount, hasFilter, resetShown = true) {
      if (window.DiscoveryGrid?.refreshGridCounts) {
        window.DiscoveryGrid.refreshGridCounts(
          this,
          panel,
          grid,
          visibleCount,
          hasFilter,
          resetShown
        );
      }
    }

    /* ------------------------------------------------------------------ */
    /* Date + location                                                      */
    /* ------------------------------------------------------------------ */

    bindDateLocationForInit() {
      if (window.DiscoveryDateLocation?.bindDateLocation) {
        window.DiscoveryDateLocation.bindDateLocation(this, { suppressInitialApply: true });
      }
    }

    applyDateLocationFilter() {
      if (window.DiscoveryDateLocation?.applyDateLocationFilter) {
        window.DiscoveryDateLocation.applyDateLocationFilter(this);
      }
    }

    applyInitialFilters() {
      // Keep first paint light: recompute only the active panel.
      this.recomputePanel(this.currentView, { resetShown: true });
    }

    formatDateDisplay(val) {
      const raw = (val || '').trim();
      if (!raw) return '';
      const [y, mo, d] = raw.slice(0, 10).split('-');
      if (!y || !mo || !d || y.length !== 4) return raw;
      const yi = parseInt(y, 10);
      const mi = parseInt(mo, 10) - 1;
      const di = parseInt(d, 10);
      if (Number.isNaN(yi) || Number.isNaN(mi) || Number.isNaN(di)) return raw;
      const dt = new Date(yi, mi, di);
      if (dt.getFullYear() !== yi || dt.getMonth() !== mi || dt.getDate() !== di) return raw;
      const rawLang = document.documentElement.getAttribute('lang') || 'en-GB';
      const lang = rawLang.toLowerCase().startsWith('en') ? 'en-GB' : rawLang;
      try {
        return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(dt);
      } catch (_e) {
        const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        return `${di} ${months[mi]}`;
      }
    }

    bindDatePicker() {
      if (window.DiscoveryDateLocation?.bindDatePicker) {
        window.DiscoveryDateLocation.bindDatePicker(this);
      }
    }

    /* ------------------------------------------------------------------ */
    /* Tabs + panels                                                        */
    /* ------------------------------------------------------------------ */

    getTabLabel(view) {
      // Use translated label from tab text.
      const tab = this.container && (
        this.container.querySelector('[data-discovery-view="' + view + '"]') ||
        (view.startsWith('delivery') ? this.container.querySelector('[data-discovery-type="delivery"]') : null)
      );
      return tab ? tab.textContent.trim() : view;
    }

    updateTabs(view) {
      const h = $(this.container, '[data-discovery-header]');
      if (!h) return;
      $$(h, '.discovery__tab').forEach(tab => {
        const v     = tab.getAttribute('data-discovery-view');
        const type  = tab.getAttribute('data-discovery-type');
        const match = v === view || (type === 'delivery' && view.startsWith('delivery')) || type === view;
        tab.classList.toggle('is-active', !!match);
        if (tab.tagName === 'A') {
          if (match) tab.setAttribute('aria-current', 'page');
          else tab.removeAttribute('aria-current');
        } else {
          tab.setAttribute('aria-pressed', !!match);
        }
      });
      const lbl = $(h, '[data-discovery-trigger-label]');
      if (lbl) lbl.textContent = this.getTabLabel(view);
    }

    updateFiltersActive() {
      $$(this.container, '[data-discovery-filter-offerings]').forEach(el =>
        el.querySelectorAll('[data-discovery-view]').forEach(o =>
          o.classList.toggle('is-active', o.getAttribute('data-discovery-view') === this.currentView)
        )
      );
    }

    /** Badges: secondary = cuisine or keukentype; more = rest (combined on mobile). */
    updateFilterHeaderBtns(form) {
      let moreCount = 0;
      let secCount = 0;
      if (form) {
        form.querySelectorAll('[data-discovery-filter-section="cuisine"] input[type="checkbox"]:checked').forEach(() => secCount++);
        form.querySelectorAll('[data-discovery-filter-section="kitchen-type"] input[type="checkbox"]:checked').forEach(() => secCount++);
        form.querySelectorAll('[data-discovery-filter-section="more"] input[type="checkbox"]:checked').forEach(() => moreCount++);
        form.querySelectorAll('select').forEach((sel) => { if (sel.value) moreCount++; });
        if (form.querySelector('[data-discovery-filter="price-min"]')?.value) moreCount++;
        if (form.querySelector('[data-discovery-filter="price-max"]')?.value) moreCount++;
      }
      const hasSplit = !!(form?.querySelector('[data-discovery-filter-section="cuisine"], [data-discovery-filter-section="kitchen-type"]'));
      const mobile = window.matchMedia('(max-width: 749px)').matches;
      const moreTotal = hasSplit && mobile ? moreCount + secCount : moreCount;

      const moreBtn = $(this.container, '[data-discovery-more-filters]');
      if (moreBtn) {
        moreBtn.classList.toggle('discovery__header-chip--active', moreTotal > 0);
        const badge = moreBtn.querySelector('[data-discovery-more-count]');
        if (badge) { badge.textContent = moreTotal > 0 ? String(moreTotal) : ''; badge.hidden = moreTotal === 0; }
      }
      const secBtn = $(this.container, '[data-discovery-secondary-filters]');
      if (secBtn) {
        secBtn.classList.toggle('discovery__header-chip--active', secCount > 0);
        const cb = secBtn.querySelector('[data-discovery-secondary-count]');
        if (cb) { cb.textContent = secCount > 0 ? String(secCount) : ''; cb.hidden = secCount === 0; }
      }
    }

    toggleDateLocation() {
      const dw      = $(this.container, '[data-discovery-date-wrap]');
      const lw      = $(this.container, '[data-discovery-location-wrap]');
      const showDate = this.currentType === 'delivery' || this.currentType === 'privatechef';
      dw?.classList.toggle('is-hidden', !showDate);
      lw?.classList.toggle('is-hidden',  showDate);
    }

    showPanel(view) {
      $$(this.container, '[data-discovery-panel]').forEach((p) => {
        const match = p.getAttribute('data-discovery-panel') === view;
        p.classList.toggle('is-active', match);
        p.hidden = !match;
        if (match) this.initMapForPanel(view);
      });
      syncDiscoveryMapBodyClass();
      this.updateMapFab();
    }

    /* ------------------------------------------------------------------ */
    /* Load more                                                            */
    /* ------------------------------------------------------------------ */

    bindLoadMore() {
      if (window.DiscoveryGrid?.bindLoadMore) {
        window.DiscoveryGrid.bindLoadMore(this);
      }
    }

    handleLoadMore(wrap) {
      if (window.DiscoveryGrid?.handleLoadMore) {
        window.DiscoveryGrid.handleLoadMore(this, wrap);
      }
    }

    bindFilterOptionLayout() {
      if (window.DiscoveryGrid?.bindFilterOptionLayout) {
        window.DiscoveryGrid.bindFilterOptionLayout(this);
      }
    }

    bindPriceSliders() {
      if (window.DiscoveryGrid?.bindPriceSliders) {
        window.DiscoveryGrid.bindPriceSliders(this);
      }
    }

    /* ------------------------------------------------------------------ */
    /* Map                                                                  */
    /* ------------------------------------------------------------------ */

    isMobileFilters() {
      return window.DiscoveryMapUi?.isMobileFilters
        ? window.DiscoveryMapUi.isMobileFilters()
        : window.innerWidth <= 989;
    }

    updateMapFab() {
      if (window.DiscoveryMapUi?.updateMapFab) {
        window.DiscoveryMapUi.updateMapFab(this);
      }
    }

    bindMapFab() {
      if (window.DiscoveryMapUi?.bindMapFab) {
        window.DiscoveryMapUi.bindMapFab(this);
      }
    }

    /** Lazy-init map for the given panel. */
    initMapForPanel(panel, forceInit = false) {
      if (window.DiscoveryMapUi?.initMapForPanel) {
        window.DiscoveryMapUi.initMapForPanel(this, panel, forceInit);
      }
    }

    handleGeolocate() {
      if (window.DiscoveryMapUi?.handleGeolocate) {
        window.DiscoveryMapUi.handleGeolocate(this);
      }
    }
  }

  /* -------------------------------------------------------------------- */
  /* Bootstrap                                                              */
  /* -------------------------------------------------------------------- */

  function init(container) {
    const el = container ?? document.querySelector('[data-discovery]');
    if (!el || el.discoveryInstance) return;
    applyInitialUrlView(el);
    try {
      el.discoveryInstance = new Discovery(el);
      el.discoveryInstance.init();
    } catch (e) { /* ignore */ }
  }

  function runInit() { document.querySelectorAll('[data-discovery]').forEach(init); }
  function runInitAndSync() { runInit(); syncDiscoveryMapBodyClass(); }

  if (window.SousPopups) {
    window.SousPopups.register('category-discovery', () => {
      document.querySelectorAll('[data-discovery]').forEach((root) => {
        closeCategoryDropdownInRoot(root);
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', runInitAndSync);
  else runInitAndSync();

  document.addEventListener('shopify:section:load', (e) => {
    const el = e.target?.querySelector('[data-discovery]')
      ?? e.target?.closest('[data-discovery]')
      ?? document.querySelector('[data-discovery]');
    if (el && !el.discoveryInstance) init(el);
  });
})();