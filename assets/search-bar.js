/**
 * Search bar – category dropdown, date/location toggle, loading state
 * Submits to discovery with type, date, location as query params
 */
(function () {
  'use strict';

  const TYPES_WITH_DATE = ['delivery', 'privatechef'];
  const TYPES_WITH_LOCATION = ['pickup', 'dinein'];

  const formatDateDisplay = (val) => {
    if (!val) return '';
    const parts = val.split('-');
    const y = parseInt(parts[0], 10);
    const mo = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (!y || !mo || !d) return val;
    const date = new Date(y, mo - 1, d);
    if (Number.isNaN(date.getTime())) return val;
    if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return val;
    const rawLang = document.documentElement.getAttribute('lang') || 'en-GB';
    const lang = rawLang.toLowerCase().startsWith('en') ? 'en-GB' : rawLang;
    try {
      return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(date);
    } catch (_e) {
      const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
      return `${d} ${months[mo - 1]}`;
    }
  };

  const getTodayKey = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const handleSubmit = (form, e) => {
    const baseUrl = (form.dataset && form.dataset.searchBarDiscovery) || form.action || '';
    if (!baseUrl || typeof baseUrl !== 'string') return;
    e.preventDefault();
    if (form.dataset.searchBarSubmitting) return;
    form.dataset.searchBarSubmitting = '1';
    const btn = form.querySelector('[data-search-bar-submit]');
    const spinner = form.querySelector('[data-search-bar-spinner]');
    if (btn) btn.disabled = true;
    if (spinner) {
      spinner.hidden = false;
      spinner.removeAttribute('aria-hidden');
    }
    form.classList.add('is-loading');
    try {
      const fd = new FormData(form);
      const params = new URLSearchParams();
      ['type', 'date', 'location'].forEach((key) => {
        const v = fd.get(key);
        if (v && String(v).trim()) params.set(key, String(v).trim());
      });
      const qs = params.toString();
      const base = String(baseUrl).replace(/\?.*$/, '').trim();
      const url = base ? (qs ? `${base}?${qs}` : base) : `${window.location.pathname}${qs ? `?${qs}` : ''}`;
      if (url) window.location.assign(url);
      else throw new Error('Invalid discovery URL');
    } catch (err) {
      delete form.dataset.searchBarSubmitting;
      if (btn) btn.disabled = false;
      if (spinner) {
        spinner.hidden = true;
        spinner.setAttribute('aria-hidden', 'true');
      }
      form.classList.remove('is-loading');
      form.submit();
    }
  };

  const resetSubmitState = (form) => {
    if (!form) return;
    delete form.dataset.searchBarSubmitting;
    form.classList.remove('is-loading');
    const btn = form.querySelector('[data-search-bar-submit]');
    const spinner = form.querySelector('[data-search-bar-spinner]');
    if (btn) btn.disabled = false;
    if (spinner) {
      spinner.hidden = true;
      spinner.setAttribute('aria-hidden', 'true');
    }
  };

  const toggleWhenFields = (form, type) => {
    const dateWrap = form.querySelector('[data-search-bar-date-wrap]');
    const locWrap = form.querySelector('[data-search-bar-location-wrap]');
    if (!dateWrap || !locWrap) return;
    const dateInp = dateWrap.querySelector('[data-search-bar-date-input]');
    const locInp = locWrap.querySelector('[data-search-bar-location-input]');
    const useDate = TYPES_WITH_DATE.includes(type);
    dateWrap.classList.toggle('is-hidden', !useDate);
    locWrap.classList.toggle('is-hidden', useDate);
    if (dateInp) dateInp.setAttribute('name', useDate ? 'date' : '');
    if (locInp) locInp.setAttribute('name', useDate ? '' : 'location');
  };

  const updateDatePlaceholder = (form) => {
    const inp = form.querySelector('[data-search-bar-date-input]');
    if (!inp) return;
    const field = inp.closest('.search-bar__field');
    const display = form.querySelector('[data-search-bar-date-display]');
    const hasVal = inp.value !== '';
    if (field) field.classList.toggle('has-value', hasVal);
    if (display) {
      display.textContent = hasVal ? formatDateDisplay(inp.value) : '';
      display.hidden = !hasVal;
    }
  };

  const initForm = (form) => {
    if (form.dataset.searchBarInited) return;
    form.dataset.searchBarInited = 'true';

    const dropdown = form.querySelector('[data-search-bar-dropdown]');
    const hiddenInput = form.querySelector('[data-search-bar-type-input]');
    const valueEl = form.querySelector('[data-search-bar-type-value]');
    const options = form.querySelectorAll('[data-search-bar-type-option]');
    const dropdownOverlay = form.querySelector('[data-search-bar-dropdown-overlay]');
    const dropdownList = form.querySelector('[data-search-bar-type-list]');
    const dropdownCloseBtn = form.querySelector('[data-search-bar-drawer-close]');
    const dateInput = form.querySelector('[data-search-bar-date-input]');
    const dateTrigger = form.querySelector('[data-search-bar-date-trigger]');
    const calendarPopup = form.querySelector('[data-search-bar-calendar-popup]');
    const calendarOverlay = form.querySelector('[data-search-bar-calendar-overlay]');
    const calendarCloseBtn = form.querySelector('[data-search-bar-calendar-close]');
    const calendarConfirmBtn = form.querySelector('[data-search-bar-calendar-confirm]');
    const initialType = (hiddenInput && hiddenInput.value) || 'delivery';
    let calendarApi = null;
    let disarmPopupScroll = null;
    const mobileMql = window.matchMedia('(max-width: 749px)');
    const inlineDropdownHost = dropdown;
    const inlineCalendarHost = calendarPopup?.parentElement || null;

    const syncCategoryMobilePortal = () => {
      if (!dropdown || !dropdownOverlay || !dropdownList || !inlineDropdownHost) return;
      const useMobilePortal = mobileMql.matches;
      dropdownOverlay.classList.toggle('search-bar__dropdown-overlay--mobile', useMobilePortal);
      dropdownList.classList.toggle('search-bar__list--mobile', useMobilePortal);
      if (useMobilePortal) {
        if (dropdownOverlay.parentElement !== document.body) document.body.appendChild(dropdownOverlay);
        if (dropdownList.parentElement !== document.body) document.body.appendChild(dropdownList);
      } else {
        dropdownOverlay.classList.remove('is-open');
        dropdownList.classList.remove('is-open');
        if (dropdownOverlay.parentElement !== inlineDropdownHost) inlineDropdownHost.appendChild(dropdownOverlay);
        if (dropdownList.parentElement !== inlineDropdownHost) inlineDropdownHost.appendChild(dropdownList);
      }
    };
    syncCategoryMobilePortal();
    if (typeof mobileMql.addEventListener === 'function') {
      mobileMql.addEventListener('change', syncCategoryMobilePortal);
    } else if (typeof mobileMql.addListener === 'function') {
      mobileMql.addListener(syncCategoryMobilePortal);
    }

    const syncCalendarSheetMode = () => {
      if (!calendarPopup || !calendarOverlay) return;
      const isMobile = mobileMql.matches;
      calendarPopup.classList.toggle('is-mobile-sheet', isMobile);
      if (!isMobile) {
        calendarOverlay.classList.remove('is-open');
        calendarOverlay.classList.add('hidden');
      }
    };
    const syncCalendarMobilePortal = () => {
      if (!calendarPopup || !calendarOverlay || !inlineCalendarHost) return;
      const useMobilePortal = mobileMql.matches;
      if (useMobilePortal) {
        if (calendarOverlay.parentElement !== document.body) document.body.appendChild(calendarOverlay);
        if (calendarPopup.parentElement !== document.body) document.body.appendChild(calendarPopup);
      } else {
        if (calendarOverlay.parentElement !== inlineCalendarHost) inlineCalendarHost.appendChild(calendarOverlay);
        if (calendarPopup.parentElement !== inlineCalendarHost) inlineCalendarHost.appendChild(calendarPopup);
      }
    };
    syncCalendarSheetMode();
    syncCalendarMobilePortal();
    if (typeof mobileMql.addEventListener === 'function') {
      mobileMql.addEventListener('change', syncCalendarSheetMode);
      mobileMql.addEventListener('change', syncCalendarMobilePortal);
    } else if (typeof mobileMql.addListener === 'function') {
      mobileMql.addListener(syncCalendarSheetMode);
      mobileMql.addListener(syncCalendarMobilePortal);
    }

    const anySearchPopupOpen = () =>
      (dropdown && dropdown.hasAttribute('open')) ||
      (calendarPopup && !calendarPopup.classList.contains('hidden'));

    const syncPopupScrollClose = () => {
      if (disarmPopupScroll) {
        disarmPopupScroll();
        disarmPopupScroll = null;
      }
      const B = window.SousDropdownBehavior;
      if (!B || typeof B.armScrollToClose !== 'function' || !anySearchPopupOpen()) return;
      disarmPopupScroll = B.armScrollToClose(anySearchPopupOpen, () => {
        if (dropdown && dropdown.hasAttribute('open')) dropdown.removeAttribute('open');
        if (calendarApi) calendarApi.close();
        else if (calendarPopup && !calendarPopup.classList.contains('hidden')) calendarPopup.classList.add('hidden');
        disarmPopupScroll = null;
      });
    };

    if (dropdown) {
      dropdown.addEventListener('toggle', () => {
        syncCategoryMobilePortal();
        if (dropdown.open && window.SousPopups) window.SousPopups.open('category-search');
        if (dropdownOverlay) dropdownOverlay.classList.toggle('is-open', dropdown.open);
        if (dropdownList) dropdownList.classList.toggle('is-open', dropdown.open);
        if (window.SousDropdownBehavior?.syncMobileDrawerState) {
          window.SousDropdownBehavior.syncMobileDrawerState();
        }
        syncPopupScrollClose();
      });
    }

    if (dropdownOverlay && dropdown) {
      dropdownOverlay.addEventListener('click', (e) => {
        e.preventDefault();
        dropdown.removeAttribute('open');
        dropdownOverlay.classList.remove('is-open');
        dropdownList?.classList.remove('is-open');
        if (window.SousDropdownBehavior?.syncMobileDrawerState) {
          window.SousDropdownBehavior.syncMobileDrawerState();
        }
      });
    }

    if (dropdownCloseBtn && dropdown) {
      dropdownCloseBtn.addEventListener('click', (e) => {
        e.preventDefault();
        dropdown.removeAttribute('open');
      });
    }

    toggleWhenFields(form, initialType);
    updateDatePlaceholder(form);
    if (dateInput) {
      const onDateChange = () => updateDatePlaceholder(form);
      dateInput.addEventListener('change', onDateChange);
    }

    if (window.SousCalendar && dateInput && dateTrigger) {
      calendarApi = window.SousCalendar.create({
        root: form,
        trigger: dateTrigger,
        popup: calendarPopup,
        grid: calendarPopup?.querySelector('[data-search-bar-calendar-grid]'),
        monthLabel: calendarPopup?.querySelector('[data-search-bar-calendar-month]'),
        prev: calendarPopup?.querySelector('[data-search-bar-calendar-prev]'),
        next: calendarPopup?.querySelector('[data-search-bar-calendar-next]'),
        getValue: () => dateInput.value || '',
        setValue: (value) => {
          dateInput.value = value;
          dateInput.dispatchEvent(new Event('change', { bubbles: true }));
        },
        isSelectable: (_parts, value) => value >= getTodayKey(),
        shouldCloseOnSelect: () => !mobileMql.matches,
        classNames: {
          weekday: 'search-bar__calendar-weekday',
          cell: 'search-bar__calendar-cell',
          cellEmpty: 'search-bar__calendar-cell--empty',
          cellSelected: 'is-selected',
          cellDisabled: 'is-disabled'
        },
        onOpen: () => {
          syncCalendarSheetMode();
          syncCalendarMobilePortal();
          if (calendarOverlay) {
            calendarOverlay.classList.remove('hidden');
            calendarOverlay.classList.toggle('is-open', mobileMql.matches);
          }
          if (window.SousDropdownBehavior?.syncMobileDrawerState) {
            window.SousDropdownBehavior.syncMobileDrawerState();
          }
          syncPopupScrollClose();
        },
        onClose: () => {
          if (calendarOverlay) {
            calendarOverlay.classList.remove('is-open');
            calendarOverlay.classList.add('hidden');
          }
          if (window.SousDropdownBehavior?.syncMobileDrawerState) {
            window.SousDropdownBehavior.syncMobileDrawerState();
          }
          syncPopupScrollClose();
        }
      });
    }

    if (calendarOverlay) {
      calendarOverlay.addEventListener('click', (e) => {
        e.preventDefault();
        if (calendarApi) calendarApi.close();
        else if (calendarPopup && !calendarPopup.classList.contains('hidden')) {
          calendarPopup.classList.add('hidden');
        }
        calendarOverlay.classList.remove('is-open');
        calendarOverlay.classList.add('hidden');
        if (window.SousDropdownBehavior?.syncMobileDrawerState) {
          window.SousDropdownBehavior.syncMobileDrawerState();
        }
      });
    }

    if (calendarCloseBtn) {
      calendarCloseBtn.addEventListener('click', (e) => {
        e.preventDefault();
        calendarApi?.close?.();
      });
    }

    if (calendarConfirmBtn) {
      calendarConfirmBtn.addEventListener('click', (e) => {
        e.preventDefault();
        calendarApi?.close?.();
      });
    }

    options.forEach((opt) => {
      opt.addEventListener('click', (e) => {
        e.preventDefault();
        const value = opt.dataset.value;
        const optText = opt.querySelector('.search-bar__option-text');
        const label = (optText && optText.textContent ? optText.textContent.trim() : '') || value;
        if (hiddenInput) hiddenInput.value = value;
        if (valueEl) valueEl.textContent = label;
        options.forEach((o) => o.classList.toggle('is-selected', o.dataset.value === value));
        toggleWhenFields(form, value);
        if (dropdown) dropdown.removeAttribute('open');
      });
    });

    form.addEventListener('submit', (e) => {
      if (form.dataset.searchBarDiscovery) handleSubmit(form, e);
    });

    document.addEventListener('click', (e) => {
      if (dropdown && dropdown.hasAttribute('open') && !dropdown.contains(e.target)) {
        dropdown.removeAttribute('open');
      }
    });
  };

  const init = () => {
    document.querySelectorAll('[data-search-bar]').forEach(initForm);
  };

  const resetAllSubmitStates = () => {
    document.querySelectorAll('[data-search-bar]').forEach(resetSubmitState);
  };

  if (window.SousPopups) {
    window.SousPopups.register('category-search', () => {
      document.querySelectorAll('[data-search-bar-dropdown][open]').forEach((d) => d.removeAttribute('open'));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.addEventListener('pageshow', resetAllSubmitStates);

  if (typeof Shopify !== 'undefined' && Shopify.designMode) {
    document.addEventListener('shopify:section:load', init);
  }
})();
