/**
 * DiscoveryDateLocation — date + location wiring.
 * Location: forward-geocode once → store lat/lng on pickup + dine-in → filter grid by haversine vs card metafields.
 */
(function () {
  'use strict';

  const $ = (el, sel) => (el ? el.querySelector(sel) : null);
  const getTodayKey = () => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(
      n.getDate()
    ).padStart(2, '0')}`;
  };

  function toggleFieldValueUi(field, placeholderEl, displayEl, value, formatter) {
    const hasValue = !!(value || '').trim();
    field?.classList.toggle('has-value', hasValue);
    if (placeholderEl) placeholderEl[hasValue ? 'setAttribute' : 'removeAttribute']('hidden', '');
    if (displayEl) {
      displayEl.textContent = hasValue ? (formatter ? formatter(value) : value) : '';
      displayEl.hidden = !hasValue;
    }
  }

  function setBothLocationCoords(instance, coord) {
    if (!instance.setLocationCoords) return;
    if (coord && typeof coord.lat === 'number' && typeof coord.lng === 'number') {
      instance.setLocationCoords('pickup', coord);
      instance.setLocationCoords('dinein', coord);
    } else {
      instance.setLocationCoords('pickup', null);
      instance.setLocationCoords('dinein', null);
    }
  }

  function syncMapClear(instance) {
    if (instance.currentType !== 'pickup' && instance.currentType !== 'dinein') return;
    const map = instance.container.querySelector(
      `[data-discovery-map][data-discovery-map-panel="${instance.currentView}"]`
    )?.discoveryMapInstance;
    if (map && typeof map.fitToMarkers === 'function') map.fitToMarkers();
  }

  /**
   * Geocode the location field once, store coords for both panels, re-filter.
   * Call after page load when URL contains ?location= so pickup/dine-in filters work.
   */
  function hydrateLocationCoordsFromInput(instance) {
    const locInp = instance.locationInput;
    if (!locInp || typeof window.DiscoveryMapGeocode !== 'function') return Promise.resolve();
    const val = (locInp.value || '').trim();
    if (!val) return Promise.resolve();
    return window.DiscoveryMapGeocode(val).then((coord) => {
      const current = (locInp.value || '').trim();
      if (current !== val) return;
      if (coord && typeof coord.lat === 'number' && typeof coord.lng === 'number') {
        setBothLocationCoords(instance, coord);
      } else {
        setBothLocationCoords(instance, null);
      }
    });
  }

  function bindDateLocation(instance, opts = {}) {
    const suppressInitialApply = !!opts.suppressInitialApply;
    const dateInp = instance.dateInput;
    const locInp = instance.locationInput;
    const dateField = dateInp?.closest('.discovery__field');
    const datePh = $(instance.container, '[data-discovery-date-placeholder]');
    const dateDisplay = $(instance.container, '[data-discovery-date-display]');

    if (dateInp) {
      const updateDate = () => {
        toggleFieldValueUi(dateField, datePh, dateDisplay, dateInp.value, (v) =>
          instance.formatDateDisplay(v)
        );
        instance.pushUrl();
        instance.applyDateLocationFilter();
      };
      dateInp.addEventListener('change', updateDate);
      if (!suppressInitialApply) {
        updateDate();
      } else {
        toggleFieldValueUi(dateField, datePh, dateDisplay, dateInp.value, (v) =>
          instance.formatDateDisplay(v)
        );
      }
    }

    if (locInp) {
      const locField = locInp.closest('[data-discovery-location-field]') || locInp.closest('.discovery__field');

      const runLocationPipeline = () => {
        const val = (locInp.value || '').trim();
        locField?.classList.toggle('has-value', val.length > 0);
        instance.pushUrl();

        if (!val) {
          setBothLocationCoords(instance, null);
          instance.applyDateLocationFilter();
          syncMapClear(instance);
          return;
        }

        if (typeof window.DiscoveryMapGeocode !== 'function') {
          instance.applyDateLocationFilter();
          return;
        }

        const query = val;
        window.DiscoveryMapGeocode(query)
          .then((coord) => {
            const current = (locInp.value || '').trim();
            if (current !== query) return;
            setBothLocationCoords(instance, coord);
            instance.applyDateLocationFilter();
          })
          .catch(() => {
            setBothLocationCoords(instance, null);
            instance.applyDateLocationFilter();
          });
      };

      let debounce;
      locInp.addEventListener('input', () => {
        const v = (locInp.value || '').trim();
        locField?.classList.toggle('has-value', v.length > 0);
        clearTimeout(debounce);
        debounce = setTimeout(runLocationPipeline, 400);
      });
      locInp.addEventListener('change', runLocationPipeline);
      if (!suppressInitialApply) {
        runLocationPipeline();
      } else {
        locField?.classList.toggle('has-value', !!(locInp.value || '').trim());
      }
    }
  }

  function applyDateLocationFilter(instance) {
    instance.recomputePanel(instance.currentView, { resetShown: true });
  }

  function bindDatePicker(instance) {
    if (!window.SousCalendar) return;

    const picker = $(instance.container, '[data-discovery-date-picker]');
    const input = $(picker, '[data-discovery-date-input]');
    const grid = $(picker, '[data-discovery-calendar-grid]');
    const month = $(picker, '[data-discovery-calendar-month]');
    const trigger = $(picker, '[data-discovery-date-trigger]');
    const popup = $(picker, '[data-discovery-calendar-popup]');
    const overlay = $(picker, '[data-discovery-calendar-overlay]');
    const closeBtn = $(picker, '[data-discovery-calendar-close]');
    const confirmBtn = $(picker, '[data-discovery-calendar-confirm]');

    if (!picker || !trigger || !popup || !grid || !month || !input) return;

    instance.datePicker = window.SousCalendar.create({
      root: picker,
      trigger,
      popup,
      grid,
      monthLabel: month,
      prev: $(picker, '[data-discovery-calendar-prev]'),
      next: $(picker, '[data-discovery-calendar-next]'),
      getValue: () => input.value || '',
      setValue: (v) => {
        input.value = v;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      },
      isSelectable: (_, v) => v >= getTodayKey(),
      shouldCloseOnSelect: () => !window.matchMedia('(max-width: 749px)').matches,
      classNames: {
        weekday: 'discovery__calendar-weekday',
        cell: 'discovery__calendar-cell',
        cellEmpty: 'discovery__calendar-cell--empty',
        cellSelected: 'is-selected',
        cellDisabled: 'is-disabled',
      },
      onOpen: () => {
        if (overlay) overlay.classList.remove('hidden');
        if (window.SousDropdownBehavior?.syncMobileDrawerState) {
          window.SousDropdownBehavior.syncMobileDrawerState();
        }
      },
      onClose: () => {
        if (overlay) overlay.classList.add('hidden');
        if (window.SousDropdownBehavior?.syncMobileDrawerState) {
          window.SousDropdownBehavior.syncMobileDrawerState();
        }
      },
    });

    if (overlay) {
      overlay.addEventListener('click', (e) => {
        e.preventDefault();
        instance.datePicker?.close?.();
      });
    }

    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        instance.datePicker?.close?.();
      });
    }

    if (confirmBtn) {
      confirmBtn.addEventListener('click', (e) => {
        e.preventDefault();
        instance.datePicker?.close?.();
      });
    }
  }

  window.DiscoveryDateLocation = {
    bindDateLocation,
    applyDateLocationFilter,
    bindDatePicker,
    hydrateLocationCoordsFromInput,
  };
})();
