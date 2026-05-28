/**
 * DiscoveryGrid UI helpers — DOM-only (filters, counts, load more).
 */
(function () {
  'use strict';

  const $ = (el, sel) => (el ? el.querySelector(sel) : null);
  const $$ = (el, sel) => (el ? Array.from(el.querySelectorAll(sel)) : []);


  function getPanelContext(instance, panel) {
    const panelName = panel?.getAttribute('data-discovery-panel') || '';
    const state = instance.getPanelState ? instance.getPanelState(panelName) : {};
    return {
      panelName,
      sidebar: state?.sidebar || {},
      date: instance.selectedDate || '',
      location: instance.selectedLocation || '',
      locationCoords: instance.getLocationCoords ? instance.getLocationCoords(panelName) : null,
    };
  }

  /** Product grids that lazy-load extra pages via Discovery.ensurePanelDataHydrated */
  function panelSupportsLazyHydration(panelName) {
    return (
      panelName === 'delivery-menubox' ||
      panelName === 'delivery-shop' ||
      panelName === 'privatechef'
    );
  }

  /** True when more grid rows can still be fetched from the server (not yet in the DOM). */
  function needsMoreProductRows(instance, panel, grid) {
    const panelName = panel?.getAttribute('data-discovery-panel') || '';
    if (!panelSupportsLazyHydration(panelName)) return false;
    const total = parseInt(panel.getAttribute('data-discovery-total') || '0', 10);
    const rendered = $$(grid, 'li').length;
    if (!total || rendered >= total) return false;
    const dh = instance.getPanelState?.(panelName)?.dataHydration;
    return !!(dh && !dh.loadedAll);
  }

  function getLoadMoreLabels(instance) {
    const root = instance?.container;
    const more = root?.getAttribute('data-discovery-load-more-label') || 'Load more';
    const less = root?.getAttribute('data-discovery-load-less-label') || 'Load less';
    return { more, less };
  }

  /** Toggle label; keep visible when a second page exists or server has more rows. */
  function syncLoadMoreButton(instance, wrap, panel, grid) {
    if (!wrap || !grid) return;
    const matching = $$(grid, 'li:not(.discovery__filter-hidden)');
    const perPage = parseInt(grid.getAttribute('data-discovery-items-per-page') || '12', 10);
    const showCount = parseInt(wrap.getAttribute('data-visible') || String(perPage), 10);
    const pendingRows = needsMoreProductRows(instance, panel, grid);
    const btn = wrap.querySelector('button');
    const { more, less } = getLoadMoreLabels(instance);

    wrap.hidden = matching.length <= perPage && !pendingRows;
    if (wrap.hidden || !btn) return;

    const fullyExpanded =
      matching.length > perPage && showCount >= matching.length && !pendingRows;
    btn.textContent = fullyExpanded ? less : more;
  }

  /** Filter/date active and catalog rows still streaming in — avoid partial match counts & empty flash. */
  function pendingFilterHydration(instance, panel, grid, hasFilter) {
    return !!(hasFilter && needsMoreProductRows(instance, panel, grid));
  }

  function recomputeAndRender(instance, panel, opts = {}) {
    const grid = $(panel, '[data-discovery-grid]');
    if (!grid) return;

    const { panelName, sidebar, date, location, locationCoords } = getPanelContext(instance, panel);
    const items = $$(grid, 'li');
    const hasSidebar = instance.isFilterStateActive(sidebar);
    const hasDate = !!(date && window.DiscoveryFilter?.panelUsesDateFilter?.(panelName));
    const hasLocation = !!(location && (panelName === 'pickup' || panelName === 'dinein'));
    const hasFilter = hasSidebar || hasDate || hasLocation;

    const visible = items.filter((item) =>
      window.DiscoveryFilter.matchesAll(item, panelName, sidebar, date, location, locationCoords)
    );
    const visibleSet = new Set(visible);

    items.forEach((item) => {
      const show = visibleSet.has(item);
      item.classList.toggle('discovery__filter-hidden', !show);
    });

    const perPage = parseInt(grid.getAttribute('data-discovery-items-per-page') || '12', 10);
    const loadMore = panel.querySelector('[data-discovery-load-more]');
    const showCount = opts.resetShown === false
      ? Math.min(visible.length, parseInt(loadMore?.getAttribute('data-visible') || String(perPage), 10))
      : Math.min(perPage, visible.length);

    let idx = 0;
    items.forEach((item) => {
      const hidden = item.classList.contains('discovery__filter-hidden');
      const showRow = !hidden && idx++ < showCount;
      const next = showRow ? '' : 'none';
      if (item.style.display !== next) item.style.display = next;
    });

    if (loadMore) {
      loadMore.setAttribute('data-visible', String(showCount));
      syncLoadMoreButton(instance, loadMore, panel, grid);
    }

    panel.toggleAttribute('data-discovery-has-filters', hasFilter);
    if (!opts.skipCountUpdate) {
      instance.refreshGridCounts(panel, grid, visible.length, hasFilter, opts.resetShown !== false, true);
    }

    const form = panel.querySelector('[data-discovery-filter-form]');
    instance.updateFilterHeaderBtns(form);
    if (opts.closeSidebar) instance.setFilterSidebar(panel, false);

    if (!opts.skipCountUpdate && (panelName === 'pickup' || panelName === 'dinein')) {
      if (
        instance.mapOverlayOpen &&
        instance.currentView === panelName &&
        window.DiscoveryMapUi?.refreshMapSliderFromGrid
      ) {
        window.DiscoveryMapUi.refreshMapSliderFromGrid(instance, panelName);
      }
      window.DiscoveryMapUi?.syncMapAfterGrid?.(instance, panelName);
    }
  }

  function clearFilters(instance, panel, form) {
    form
      .querySelectorAll('input[type="number"], input[type="checkbox"], input[type="hidden"]')
      .forEach((inp) => {
        if (inp.type === 'checkbox') {
          inp.checked = false;
        } else {
          inp.value = '';
        }
      });

    form.querySelectorAll('select').forEach((sel) => {
      sel.selectedIndex = 0;
    });

    form.querySelectorAll('[data-discovery-price-wrapper]').forEach((wrapper) => {
      const sliders = Array.from(wrapper.querySelectorAll('[data-discovery-price-slider]'));
      const minSlider = sliders.find((s) => s.getAttribute('data-price-role') === 'min') || sliders[0];
      const maxSlider = sliders.find((s) => s.getAttribute('data-price-role') === 'max') || sliders[sliders.length - 1];
      const absMin = parseFloat(wrapper.getAttribute('data-price-min') || minSlider?.min || '0');
      const absMax = parseFloat(wrapper.getAttribute('data-price-max') || maxSlider?.max || '0');
      const resetMin = Number.isFinite(absMin) ? absMin : 0;
      const resetMax = Number.isFinite(absMax) ? absMax : 0;
      if (minSlider) minSlider.value = String(resetMin);
      if (maxSlider) maxSlider.value = String(resetMax);

      // Update slider visuals without re-activating hidden filter fields.
      const minLabel = wrapper.querySelector('[data-discovery-price-min-label]');
      const maxLabel = wrapper.querySelector('[data-discovery-price-max-label]');
      if (minLabel) minLabel.textContent = resetMin.toLocaleString(undefined, { maximumFractionDigits: 0 });
      if (maxLabel) maxLabel.textContent = resetMax.toLocaleString(undefined, { maximumFractionDigits: 0 });
      const range = (resetMax - resetMin) || 1;
      wrapper.style.setProperty('--price-min-pct', '0%');
      wrapper.style.setProperty('--price-max-pct', `${((resetMax - resetMin) / range) * 100}%`);

      const minField = wrapper.querySelector('[data-discovery-filter="price-min"]');
      const maxField = wrapper.querySelector('[data-discovery-filter="price-max"]');
      if (minField) minField.value = '';
      if (maxField) maxField.value = '';
    });

    const panelName = panel?.getAttribute('data-discovery-panel') || '';
    if (panelName && instance.getPanelState) {
      instance.getPanelState(panelName).sidebar = window.DiscoveryFilter?.createEmptyState
        ? window.DiscoveryFilter.createEmptyState()
        : { menuType: [], cuisine: [], level: [], region: [], extraTag: [] };
    }
    panel.removeAttribute('data-discovery-has-filters');
    recomputeAndRender(instance, panel, { resetShown: true, closeSidebar: true });
  }

  function refreshGridCounts(
    instance,
    panel,
    grid,
    visibleCount,
    hasFilter,
    resetShown = true,
    skipItemDisplay = false
  ) {
    const items    = $$(grid, 'li');
    const visible  = items.filter(
      (el) => !el.classList.contains('discovery__filter-hidden')
    );
    const visTotal = visibleCount || visible.length;
    const perPage  = parseInt(
      grid.getAttribute('data-discovery-items-per-page') || '12',
      10
    );
    const loadMore = panel?.querySelector('[data-discovery-load-more]');

    const showCount = resetShown
      ? Math.min(perPage, visTotal)
      : Math.min(
          visTotal,
          parseInt(
            loadMore?.getAttribute('data-visible') || String(perPage),
            10
          )
        );

    if (!skipItemDisplay) {
      let idx = 0;
      items.forEach((item) => {
        const hidden = item.classList.contains('discovery__filter-hidden');
        const showRow = !hidden && idx++ < showCount;
        const next = showRow ? '' : 'none';
        if (item.style.display !== next) item.style.display = next;
      });
    }

    if (loadMore) {
      if (resetShown) {
        loadMore.setAttribute(
          'data-visible',
          String(Math.min(perPage, visTotal))
        );
      }
      syncLoadMoreButton(instance, loadMore, panel, grid);
    }

    const empty = panel?.querySelector('[data-discovery-empty-state]');
    if (empty) {
      empty.hidden = visTotal > 0 || pendingFilterHydration(instance, panel, grid, hasFilter);
    }

    const countEl = panel?.querySelector('[data-discovery-showing-count]');
    if (countEl) {
      const tot = parseInt(
        countEl.getAttribute('data-discovery-total') || '0',
        10
      );
      const countTextEl = countEl.querySelector('[data-discovery-count-text]');
      const spinnerEl = countEl.querySelector('[data-discovery-count-spinner]');
      const inventoryIncomplete = pendingFilterHydration(instance, panel, grid, hasFilter);
      if (inventoryIncomplete) {
        countEl.classList.add('is-loading');
        countEl.setAttribute('aria-busy', 'true');
        const ariaLoading =
          instance.container?.getAttribute('data-discovery-aria-loading') || 'Loading';
        countEl.setAttribute('aria-label', ariaLoading);
        if (countTextEl) countTextEl.textContent = '';
        if (spinnerEl) {
          spinnerEl.hidden = false;
          spinnerEl.removeAttribute('aria-hidden');
        }
      } else {
        countEl.classList.remove('is-loading');
        countEl.removeAttribute('aria-busy');
        countEl.removeAttribute('aria-label');
        if (spinnerEl) {
          spinnerEl.hidden = true;
          spinnerEl.setAttribute('aria-hidden', 'true');
        }
        const fmt = hasFilter
          ? instance.container.getAttribute('data-count-format-showing') ||
            '__VIS__ of __TOT__ products'
          : tot === 1
            ? instance.container.getAttribute('data-count-format-total-one') ||
              '__TOT__ product'
            : instance.container.getAttribute('data-count-format-total-other') ||
              '__TOT__ products';

        const line = fmt
          .replace(/__VIS__/g, String(visTotal))
          .replace(/__TOT__/g, String(tot));
        if (countTextEl) countTextEl.textContent = line;
        else countEl.textContent = line;
      }
    }
  }

  function bindLoadMore(instance) {
    $$(instance.container, '[data-discovery-load-more]').forEach((wrap) => {
      const panel = wrap.closest('[data-discovery-panel]');
      const grid  = $(panel, '[data-discovery-grid]');
      if (!grid) return;

      const items   = $$(grid, 'li');
      const perPage = parseInt(
        grid.getAttribute('data-discovery-items-per-page') || '12',
        10
      );

      // Products beyond perPage are already hidden server-side (style="display:none"),
      // so we sync data-visible from DOM state rather than re-hiding everything.
      // This avoids a full repaint that would cause CLS on the active panel.
      // Only hide items that are not already hidden (avoids redundant style writes that
      // the browser must recalculate, and prevents CLS on panels where server already hid them)
      let idx = 0;
      items.forEach((item) => {
        if (item.classList.contains('discovery__filter-hidden')) {
          if (item.style.display !== 'none') item.style.display = 'none';
        } else {
          const shouldShow = idx++ < perPage;
          if (!shouldShow && item.style.display !== 'none') {
            item.style.display = 'none';
          } else if (shouldShow && item.style.display === 'none') {
            item.style.display = '';
          }
        }
      });

      const totalUnfiltered = items.filter(
        (el) => !el.classList.contains('discovery__filter-hidden')
      ).length;

      wrap.setAttribute(
        'data-visible',
        String(Math.min(perPage, totalUnfiltered))
      );

      instance.refreshGridCounts(panel, grid, totalUnfiltered, false, true, true);
    });
  }

  function handleLoadMore(instance, wrap) {
    if (!wrap) return;

    const panel = wrap.closest('[data-discovery-panel]');
    const grid  = $(panel, '[data-discovery-grid]');
    if (!grid) return;

    const panelName = panel.getAttribute('data-discovery-panel') || '';
    const matching = $$(grid, 'li:not(.discovery__filter-hidden)');
    const perPage  = parseInt(
      grid.getAttribute('data-discovery-items-per-page') || '12',
      10
    );
    const currentVisible = parseInt(wrap.getAttribute('data-visible') || String(perPage), 10);
    const pendingRows = needsMoreProductRows(instance, panel, grid);

    if (matching.length > perPage && currentVisible >= matching.length && !pendingRows) {
      wrap.setAttribute(
        'data-visible',
        String(Math.max(perPage, currentVisible - perPage))
      );
      recomputeAndRender(instance, panel, { resetShown: false });
      return;
    }

    // Reveal the next batch of already-loaded rows first; only then fetch more pages from the server.
    if (matching.length > currentVisible) {
      const toShow = Math.min(currentVisible + perPage, matching.length);
      wrap.setAttribute('data-visible', String(toShow));
      recomputeAndRender(instance, panel, { resetShown: false });
      return;
    }

    if (needsMoreProductRows(instance, panel, grid) && typeof instance.ensurePanelDataHydrated === 'function') {
      wrap.setAttribute('aria-busy', 'true');
      Promise.resolve(instance.ensurePanelDataHydrated(panelName))
        .finally(() => {
          wrap.removeAttribute('aria-busy');
        })
        .then(() => {
          recomputeAndRender(instance, panel, { resetShown: false });
          handleLoadMore(instance, wrap);
        })
        .catch(() => {
          recomputeAndRender(instance, panel, { resetShown: false });
        });
      return;
    }

    const toShow = Math.min(currentVisible + perPage, matching.length);
    wrap.setAttribute('data-visible', String(toShow));
    recomputeAndRender(instance, panel, { resetShown: false });
  }

  function bindFilterOptionLayout(instance) {
    $$(instance.container, '.discovery__filter-options').forEach((opts) => {
      const count = opts.querySelectorAll('.discovery__filter-option').length;
      opts.classList.toggle('discovery__filter-options--two-columns', count > 4);
    });
  }

  function bindPriceSliders(instance) {
    $$(instance.container, '[data-discovery-price-wrapper]').forEach((wrapper) => {
      const sliders = Array.from(
        wrapper.querySelectorAll('[data-discovery-price-slider]')
      );
      if (!sliders.length) return;

      const minSlider =
        sliders.find((s) => s.getAttribute('data-price-role') === 'min') ||
        sliders[0];
      const maxSlider =
        sliders.find((s) => s.getAttribute('data-price-role') === 'max') ||
        sliders[sliders.length - 1];

      const form = wrapper.closest('[data-discovery-filter-form]');
      if (!form || !minSlider || !maxSlider) return;

      const minField = form.querySelector(
        '[data-discovery-filter="price-min"]'
      );
      const maxField = form.querySelector(
        '[data-discovery-filter="price-max"]'
      );
      const minLabel = wrapper.querySelector(
        '[data-discovery-price-min-label]'
      );
      const maxLabel = wrapper.querySelector(
        '[data-discovery-price-max-label]'
      );

      const absMin = parseFloat(
        wrapper.getAttribute('data-price-min') ||
          minSlider.min ||
          '0'
      );
      const absMax = parseFloat(
        wrapper.getAttribute('data-price-max') ||
          maxSlider.max ||
          '0'
      );

      const formatValue = (value) => {
        const raw = typeof value === 'number'
          ? value
          : parseFloat(value || '0');
        const num = Number.isFinite(raw) ? raw : 0;
        return num.toLocaleString(undefined, { maximumFractionDigits: 0 });
      };

      const updateBackground = (minVal, maxVal) => {
        const range = absMax - absMin || 1;
        const clampedMin = Math.max(absMin, Math.min(minVal, absMax));
        const clampedMax = Math.max(clampedMin, Math.min(maxVal, absMax));
        const minPct = ((clampedMin - absMin) / range) * 100;
        const maxPct = ((clampedMax - absMin) / range) * 100;
        wrapper.style.setProperty('--price-min-pct', `${minPct}%`);
        wrapper.style.setProperty('--price-max-pct', `${maxPct}%`);
      };

      const sync = (writeFields) => {
        let minVal = parseFloat(
          minSlider.value || String(absMin)
        );
        let maxVal = parseFloat(
          maxSlider.value || String(absMax)
        );

        if (!Number.isFinite(minVal)) minVal = absMin;
        if (!Number.isFinite(maxVal)) maxVal = absMax;

        if (minVal > maxVal) {
          const mid = (minVal + maxVal) / 2;
          minVal = mid;
          maxVal = mid;
          minSlider.value = String(minVal);
          maxSlider.value = String(maxVal);
        }

        if (minLabel) minLabel.textContent = formatValue(minVal);
        if (maxLabel) maxLabel.textContent = formatValue(maxVal);
        updateBackground(minVal, maxVal);

        if (writeFields) {
          if (minField) minField.value = String(Math.round(minVal));
          if (maxField) maxField.value = String(Math.round(maxVal));
        }
      };

      // Initial render: labels + bar, no active filter yet.
      sync(false);

      [minSlider, maxSlider].forEach((sl) => {
        sl.addEventListener('input', () => sync(true));
        sl.addEventListener('change', () => sync(true));
      });
    });
  }

  window.DiscoveryGrid = {
    recomputeAndRender,
    clearFilters,
    refreshGridCounts,
    bindLoadMore,
    handleLoadMore,
    bindFilterOptionLayout,
    bindPriceSliders,
  };
})();

