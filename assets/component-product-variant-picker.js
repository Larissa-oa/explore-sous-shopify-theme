/**
 * Date picker: opens calendar popup, only product delivery dates are clickable.
 * Amount stepper: +/- cycles through variant values (4 → 8 → 12).
 * Uses shared SousCalendar for consistent behavior across theme.
 */
(function () {
  const dateStepState = new WeakMap();
  const DATE_STEP_ROOT = '[data-date-step-root]';

  function ensureDateStepRoot(wrapper) {
    return wrapper ? wrapper.closest(DATE_STEP_ROOT) : null;
  }

  /**
   * Date-step (full modal view) only on mobile, matching product configure drawer (max-width: 749px).
   * Experience form always lives inside data-date-step-root, so we must gate desktop/tablet explicitly.
   */
  function shouldUseDateStepModal(root) {
    if (!root) return false;
    if (!window.matchMedia('(max-width: 749px)').matches) return false;
    if (root.hasAttribute('data-experience-form')) {
      return root.classList.contains('experience-form--mobile-open');
    }
    return true;
  }

  function getDateStepState(root) {
    if (!root) return null;
    if (!dateStepState.has(root)) {
      dateStepState.set(root, {
        activeWrapper: null,
        calendar: null,
        suppressReopen: false,
        actionButton: null
      });
    }
    return dateStepState.get(root);
  }

  function closeDateStep(root) {
    if (!root) return;
    const state = getDateStepState(root);
    if (!state) return;

    state.suppressReopen = true;
    if (state.calendar?.close) state.calendar.close();

    root.classList.remove('is-date-step-open');
    if (state.activeWrapper) {
      state.activeWrapper.classList.remove('is-date-step-active');
    }
    state.activeWrapper = null;

    window.setTimeout(() => {
      state.suppressReopen = false;
    }, 0);
  }

  function setupDateStepRoot(root) {
    if (!root || root.dataset.dateStepBound === '1') return;
    const state = getDateStepState(root);
    if (!state) return;

    const backButton = root.querySelector('[data-date-step-back]');
    if (backButton) {
      backButton.addEventListener('click', (event) => {
        event.preventDefault();
        closeDateStep(root);
      });
    }

    const actionTarget = root.querySelector('[data-date-step-actions]');
    if (actionTarget) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button button--primary date-step__confirm';
      button.textContent = root.dataset.dateStepConfirmLabel || 'Select date';
      button.addEventListener('click', (event) => {
        event.preventDefault();
        closeDateStep(root);
      });
      actionTarget.appendChild(button);
      state.actionButton = button;
    }

    root.dataset.dateStepBound = '1';
  }

  function openDateStep(root, wrapper, calendar) {
    if (!root || !wrapper) return;
    setupDateStepRoot(root);
    const state = getDateStepState(root);
    if (!state) return;

    if (state.activeWrapper && state.activeWrapper !== wrapper) {
      state.activeWrapper.classList.remove('is-date-step-active');
    }

    root.classList.add('is-date-step-open');
    wrapper.classList.add('is-date-step-active');
    state.activeWrapper = wrapper;
    state.calendar = calendar || null;
  }

  function parseDateStr(str) {
    const s = String(str || '').trim();
    const dmy = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (dmy) return { day: +dmy[1], month: +dmy[2] - 1, year: +dmy[3] };
    const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (ymd) return { day: +ymd[3], month: +ymd[2] - 1, year: +ymd[1] };
    return null;
  }

  function formatDateKey(d) {
    return `${d.year}-${String(d.month + 1).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
  }

  function syncSelectedDate(wrapper, dateStr) {
    const trigger = wrapper.querySelector('[data-date-picker-trigger]');
    const input = trigger?.querySelector('.product-form__date-input');
    const radios = wrapper.querySelectorAll('.product-form__date-radios input[type="radio"]');

    const radio = Array.from(radios).find((r) => r.value === dateStr);
    if (radio && !radio.classList.contains('disabled')) {
      radio.checked = true;
      if (input) input.value = dateStr;
      radio.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  const initializedDatePickers = new WeakSet();

  function initDatePickers(container) {
    container = container || document;
    if (!window.SousCalendar) return;

    container.querySelectorAll('[data-date-picker]').forEach((wrapper) => {
      if (initializedDatePickers.has(wrapper)) return;

      const trigger = wrapper.querySelector('[data-date-picker-trigger]');
      const popup = wrapper.querySelector('[data-calendar-popup]');
      const grid = wrapper.querySelector('[data-calendar-grid]');
      const monthLabel = wrapper.querySelector('[data-calendar-month]');
      const prev = wrapper.querySelector('[data-calendar-prev]');
      const next = wrapper.querySelector('[data-calendar-next]');

      if (!trigger || !popup || !grid || !monthLabel) return;

      const availableParsed = new Map();
      const availableStr = grid.dataset.availableDates || '';
      availableStr
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => {
          const p = parseDateStr(s);
          if (p) availableParsed.set(formatDateKey(p), s);
        });

      const getSelectedKey = () => {
        const checked = wrapper.querySelector('.product-form__date-radios input[type="radio"]:checked');
        const current = checked?.value || wrapper.querySelector('.product-form__date-input')?.value || '';
        const parsed = parseDateStr(current);
        return parsed ? formatDateKey(parsed) : '';
      };

      let calendar;
      calendar = window.SousCalendar.create({
        root: wrapper,
        trigger,
        popup,
        grid,
        monthLabel,
        prev,
        next,
        getValue: () => getSelectedKey(),
        setValue: (key) => {
          const display = availableParsed.get(key);
          if (display) syncSelectedDate(wrapper, display);
        },
        isSelectable: (_parts, key) => availableParsed.has(key),
        classNames: {
          weekday: 'product-form__calendar-weekday',
          cell: 'product-form__calendar-cell',
          cellSelectable: 'product-form__calendar-cell--available',
          cellEmpty: 'product-form__calendar-cell--empty',
          cellSelected: 'is-selected',
          cellDisabled: 'product-form__calendar-cell--unavailable'
        },
        onOpen: () => {
          const root = ensureDateStepRoot(wrapper);
          if (!root || !shouldUseDateStepModal(root)) return;
          openDateStep(root, wrapper, calendar);
        },
        onClose: () => {
          const root = ensureDateStepRoot(wrapper);
          if (!root || !shouldUseDateStepModal(root)) return;
          const state = getDateStepState(root);
          if (!state || state.activeWrapper !== wrapper) return;
          if (root.classList.contains('is-date-step-open') && !state.suppressReopen) {
            window.setTimeout(() => {
              if (root.classList.contains('is-date-step-open')) {
                calendar?.open?.();
              }
            }, 0);
          }
        },
        onChange: () => {
          const root = ensureDateStepRoot(wrapper);
          if (!root || !root.classList.contains('is-date-step-open')) return;
          closeDateStep(root);
        }
      });

      if (!calendar) return;
      initializedDatePickers.add(wrapper);
    });
  }

  function handleAmountStep(wrapper, direction) {
    const prevBtn = wrapper.querySelector('[data-amount-prev]');
    const nextBtn = wrapper.querySelector('[data-amount-next]');
    const display = wrapper.querySelector('[data-amount-display]');
    const radios = Array.from(wrapper.querySelectorAll('.product-form__amount-radios input[type="radio"]'));

    if (!prevBtn || !nextBtn || !display || !radios.length) return;

    const sortedRadios = [...radios].sort((a, b) => {
      const na = parseInt(a.value, 10);
      const nb = parseInt(b.value, 10);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return String(a.value).localeCompare(String(b.value));
    });

    const availableRadios = sortedRadios.filter((r) => !r.classList.contains('disabled'));
    const idx = availableRadios.findIndex((r) => r.checked);
    const newIdx = direction === 'prev' ? Math.max(0, idx - 1) : Math.min(availableRadios.length - 1, idx < 0 ? 0 : idx + 1);
    const target = availableRadios[newIdx];

    if (target) {
      target.checked = true;
      display.textContent = target.value;
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }

    updateAmountStepperState(wrapper);
  }

  function updateAmountStepperState(wrapper) {
    const prevBtn = wrapper.querySelector('[data-amount-prev]');
    const nextBtn = wrapper.querySelector('[data-amount-next]');
    const radios = Array.from(wrapper.querySelectorAll('.product-form__amount-radios input[type="radio"]'));
    if (!prevBtn || !nextBtn || !radios.length) return;

    const sortedRadios = [...radios].sort((a, b) => {
      const na = parseInt(a.value, 10);
      const nb = parseInt(b.value, 10);
      if (!isNaN(na) && !isNaN(nb)) return na - nb;
      return String(a.value).localeCompare(String(b.value));
    });

    const availableRadios = sortedRadios.filter((r) => !r.classList.contains('disabled'));
    const idx = availableRadios.findIndex((r) => r.checked);
    const currentIdx = idx >= 0 ? idx : 0;
    const atMin = currentIdx <= 0;
    const atMax = currentIdx >= availableRadios.length - 1;

    prevBtn.disabled = atMin;
    prevBtn.classList.toggle('disabled', atMin);
    nextBtn.disabled = atMax;
    nextBtn.classList.toggle('disabled', atMax);
  }

  document.addEventListener('click', (e) => {
    const amountPrev = e.target.closest('[data-amount-prev]');
    if (amountPrev) {
      const wrapper = amountPrev.closest('[data-amount-stepper]');
      if (wrapper) {
        e.preventDefault();
        handleAmountStep(wrapper, 'prev');
        return;
      }
    }

    const amountNext = e.target.closest('[data-amount-next]');
    if (amountNext) {
      const wrapper = amountNext.closest('[data-amount-stepper]');
      if (wrapper) {
        e.preventDefault();
        handleAmountStep(wrapper, 'next');
        return;
      }
    }
  });

  function initDisplay(container) {
    container = container || document;
    container.querySelectorAll('[data-date-picker]').forEach((wrapper) => {
      const checked = wrapper.querySelector('.product-form__date-radios input[type="radio"]:checked');
      const input = wrapper.querySelector('.product-form__date-input');
      if (input && checked) input.value = checked.value;
    });

    container.querySelectorAll('[data-amount-stepper]').forEach((wrapper) => {
      const display = wrapper.querySelector('[data-amount-display]');
      const radios = wrapper.querySelectorAll('.product-form__amount-radios input[type="radio"]');
      const checked = Array.from(radios).find((r) => r.checked);
      if (display) display.textContent = checked ? checked.value : (radios[0]?.value || '');
      updateAmountStepperState(wrapper);
    });
  }

  function initAll(container) {
    initDatePickers(container);
    initDisplay(container);
  }

  document.addEventListener('DOMContentLoaded', () => initAll());
  if (document.readyState !== 'loading') initAll();

  document.addEventListener('product-info:loaded', () => {
    const el = document.querySelector('product-info');
    if (el) initAll(el);
  });
  document.addEventListener('shopify:section:load', (e) => initAll(e.target));

  // Re-init date picker after variant-selects is replaced by a product-info fetch
  // (e.g. after amount stepper changes the selected variant, HTMLUpdateUtility
  //  swaps in a new variant-selects node, discarding the old SousCalendar listeners)
  if (typeof subscribe === 'function') {
    subscribe('variant-change', () => initAll());
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const dateTrigger = e.target.closest('[data-date-picker-trigger]');
    if (dateTrigger) {
      e.preventDefault();
      dateTrigger.click();
    }
  });

  document.addEventListener('click', (event) => {
    const closeTarget = event.target.closest('[data-product-drawer-close], [data-experience-form-close]');
    if (!closeTarget) return;
    const root = closeTarget.closest(DATE_STEP_ROOT);
    if (root) closeDateStep(root);
  });
})();
