(function () {
  'use strict';

  const dataEl = document.getElementById('ExperienceFormData');
  if (!dataEl) return;
  const config = JSON.parse(dataEl.textContent);
  const T = config.translations || {};

  const variantPrices = config.variantPrices || {};
  const fallbackPpp = config.pricePerPerson || 0;
  const wineUnit = config.winePrice || 0;
  const kidsUnit = config.kidsPrice || 0;
  const modalId = config.modalId || '';
  const chefPC = String(config.chefPostalCode || '').trim();
  const travelRate = parseFloat(config.travelRatePerKm) || 0;

  let wineCount = 0;
  let kidsCount = 0;
  let travelCost = 0;

  const qs = (selector, root = document) => root.querySelector(selector);
  const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const formRoot = document.querySelector('[data-experience-form]');
  const partyRoot = document.querySelector('[data-exp-party]');

  function formatDateDots(val) {
    const s = String(val || '').trim();
    const parts = s.split('-');
    if (parts.length === 3) return `${parts[0]}.${parts[1]}.${parts[2]}`;
    return s;
  }

  function parseDateValue(val) {
    const s = String(val || '').trim();
    if (!s) return null;

    const dmy = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));

    const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (ymd) return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));

    return null;
  }

  function formatDateForSubmission(val) {
    const s = String(val || '').trim();
    if (!s) return '';

    const normalized = s.replace(/\./g, '-');
    const ymd = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;

    const dmy = normalized.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;

    return normalized;
  }

  function normalizeDay(dateObj) {
    return new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  }

  function selectFirstFutureDate() {
    const wrap = document.querySelector('[data-date-picker]');
    if (!wrap) return;

    const radios = Array.from(wrap.querySelectorAll('.product-form__date-radios input[type="radio"]'));
    if (!radios.length) return;

    const today = normalizeDay(new Date());
    let selected = null;

    radios.forEach((radio) => {
      const parsed = parseDateValue(radio.value);
      if (!parsed || Number.isNaN(parsed.getTime())) return;
      const d = normalizeDay(parsed);
      if (d >= today && (!selected || d < selected.date)) {
        selected = { radio, date: d };
      }
    });

    const target = selected ? selected.radio : radios[0];
    if (target && !target.checked) {
      target.checked = true;
      target.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function syncDateDisplay() {
    const wrap = qs('[data-date-picker]');
    if (wrap) {
      const input = qs('.product-form__date-input', wrap);
      const checked = qs('.product-form__date-radios input[type="radio"]:checked', wrap);
      if (input && checked) input.value = formatDateDots(checked.value);
    }
  }

  function closeCalendarPopup() {
    qsa('[data-date-picker] [data-calendar-popup]').forEach((popup) => {
      popup.classList.add('hidden');
    });
  }

  const getPersons = () => {
    const el = qs('[data-exp-persons] [data-amount-display]');
    const n = parseInt(el ? el.textContent : String(config.minPersons), 10);
    return !isNaN(n) && n > 0 ? n : config.minPersons;
  };

  const fmt = (cents) => '\u20AC' + (cents / 100).toFixed(2).replace('.', ',');

  const setAll = (sel, val) => {
    qsa(sel).forEach((el) => {
      el.textContent = val;
    });
  };

  const syncPartyCount = (p) => {
    qsa('[data-exp-party-count]').forEach((el) => {
      el.textContent = String(p);
    });
  };

  const recalc = () => {
    const p = getPersons();
    if (wineCount > p) {
      wineCount = p;
      updateExtraDisplay('[data-exp-wine]', wineCount);
    }
    if (kidsCount > p) {
      kidsCount = p;
      updateExtraDisplay('[data-exp-kids]', kidsCount);
    }

    const menu = variantPrices[String(p)] != null ? variantPrices[String(p)] : p * fallbackPpp;
    const wine = wineCount * wineUnit;
    const kids = kidsCount * kidsUnit;
    const travelCents = Math.round(travelCost * 100);
    const total = menu + wine + kids + travelCents;

    const pppCents = p > 0 ? Math.round(menu / p) : fallbackPpp;

    setAll('[data-exp-price-menu]', fmt(menu));
    setAll('[data-exp-adults-unit]', fmt(pppCents));
    setAll('[data-exp-price-wine]', fmt(wine));
    setAll('[data-exp-price-kids]', fmt(kids));
    setAll('[data-exp-price-travel]', fmt(travelCents));
    setAll('[data-exp-price-total]', fmt(total));
    setAll('[data-exp-mobile-total]', fmt(total));

    syncPartyCount(p);

    qsa('[data-exp-row-wine]').forEach((r) => {
      r.classList.toggle('experience-form__row--hidden', wineCount <= 0);
    });
    qsa('[data-exp-row-kids]').forEach((r) => {
      r.classList.toggle('experience-form__row--hidden', kidsCount <= 0);
    });
    qsa('[data-exp-row-travel]').forEach((r) => {
      r.classList.toggle('experience-form__row--hidden', travelCost <= 0);
    });
  };

  const updateExtraDisplay = (sel, val) => {
    const el = qs(sel + ' [data-exp-val]');
    if (el) el.textContent = val;
  };

  const handleExtraStepper = (wrapper, dir) => {
    const isWine = wrapper.hasAttribute('data-exp-wine');
    const max = getPersons();
    if (isWine) {
      wineCount = Math.max(0, Math.min(max, wineCount + dir));
      updateExtraDisplay('[data-exp-wine]', wineCount);
    } else {
      kidsCount = Math.max(0, Math.min(max, kidsCount + dir));
      updateExtraDisplay('[data-exp-kids]', kidsCount);
    }
    recalc();
    updateExtraStepperState();
  };

  const updateExtraStepperState = () => {
    const max = getPersons();

    qsa('[data-exp-wine], [data-exp-kids]').forEach((wrapper) => {
      const decBtn = qs('[data-exp-dec]', wrapper);
      const incBtn = qs('[data-exp-inc]', wrapper);
      if (!decBtn || !incBtn) return;

      const current = wrapper.hasAttribute('data-exp-wine') ? wineCount : kidsCount;
      const atMin = current <= 0;
      const atMax = current >= max;

      decBtn.disabled = atMin;
      decBtn.classList.toggle('disabled', atMin);
      incBtn.disabled = atMax;
      incBtn.classList.toggle('disabled', atMax);
    });
  };

  document.addEventListener('click', (e) => {
    const dateTrigger = e.target.closest && e.target.closest('[data-date-picker-trigger]');
    if (dateTrigger) {
      closePartyPanel();
    }

    const dec = e.target.closest('[data-exp-dec]');
    const inc = e.target.closest('[data-exp-inc]');
    if (dec) {
      const w = dec.closest('[data-exp-wine], [data-exp-kids]');
      if (w) {
        e.preventDefault();
        handleExtraStepper(w, -1);
      }
    }
    if (inc) {
      const w = inc.closest('[data-exp-wine], [data-exp-kids]');
      if (w) {
        e.preventDefault();
        handleExtraStepper(w, 1);
      }
    }

    if (!e.target.closest('[data-date-picker]')) {
      closeCalendarPopup();
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target && e.target.matches && e.target.matches('[data-date-picker] .product-form__date-radios input[type="radio"]')) {
      syncDateDisplay();
      return;
    }
    if (e.target && e.target.closest && e.target.closest('[data-exp-persons]')) {
      recalc();
      updateExtraStepperState();
    }
  });

  /* Party size dropdown */
  function closePartyPanel() {
    if (!partyRoot) return;
    const panel = qs('[data-exp-party-panel]', partyRoot);
    const btn = qs('[data-exp-party-open]', partyRoot);
    if (panel) {
      panel.hidden = true;
    }
    partyRoot.classList.remove('is-open');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function openPartyPanel() {
    if (!partyRoot) return;
    closeCalendarPopup();
    const panel = qs('[data-exp-party-panel]', partyRoot);
    const btn = qs('[data-exp-party-open]', partyRoot);
    if (!panel || !btn) return;
    panel.hidden = false;
    partyRoot.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
  }

  function togglePartyPanel() {
    if (!partyRoot) return;
    const panel = qs('[data-exp-party-panel]', partyRoot);
    if (!panel) return;
    if (panel.hidden) openPartyPanel();
    else closePartyPanel();
  }

  if (partyRoot) {
    const btn = qs('[data-exp-party-open]', partyRoot);
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        togglePartyPanel();
      });
    }
    document.addEventListener('click', (e) => {
      if (!partyRoot.classList.contains('is-open')) return;
      if (!partyRoot.contains(e.target)) closePartyPanel();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePartyPanel();
  });

  const refreshComputedState = () => {
    selectFirstFutureDate();
    syncDateDisplay();
    recalc();
    updateExtraStepperState();
  };

  refreshComputedState();

  document.addEventListener('shopify:section:load', () => {
    refreshComputedState();
  });

  if (typeof subscribe === 'function') {
    subscribe('variant-change', () => {
      refreshComputedState();
    });
  }

  const postalInput = qs('[data-exp-postal-input]');
  const postalHint = qs('[data-exp-postal-hint]');

  if (postalInput) {
    let debounceTimer = null;

    const setHint = (text) => {
      if (!postalHint) return;
      postalHint.textContent = text;
    };

    const handlePostalInput = async (value) => {
      const geo = window.ExpGeoService;

      if (!geo) {
        setHint('');
        return;
      }

      if (!geo.isValidPostalCode(value)) {
        travelCost = 0;
        setHint('');
        recalc();
        return;
      }

      if (!chefPC || !travelRate) {
        travelCost = 0;
        setHint('');
        recalc();
        return;
      }

      setHint(T.calculating || '');

      const result = await geo.calculate(chefPC, value, travelRate);

      if (result.available) {
        travelCost = result.cost;
        setHint('(~' + result.distance + ' km)');
      } else if (result.distance > 0) {
        travelCost = 0;
        setHint(T.unavailable ? '(' + T.unavailable + ')' : '');
      } else {
        travelCost = 0;
        setHint('');
      }
      recalc();
      updateExtraStepperState();
    };

    const onPostalChange = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => handlePostalInput(postalInput.value.trim()), 500);
    };

    postalInput.addEventListener('input', onPostalChange);
    postalInput.addEventListener('change', onPostalChange);
  }

  const openForm = () => {
    if (formRoot) {
      document.body.classList.remove('experience-fillout-open');
      document.body.classList.add('experience-form-open');
      formRoot.classList.add('experience-form--mobile-open');
      document.body.style.overflow = 'hidden';
    }
  };
  const closeForm = () => {
    if (formRoot) {
      document.body.classList.remove('experience-form-open');
      formRoot.classList.remove('experience-form--mobile-open');
      formRoot.classList.remove('is-date-step-open');
      qsa('[data-date-picker].is-date-step-active', formRoot).forEach((el) => {
        el.classList.remove('is-date-step-active');
      });
      document.body.style.overflow = '';
    }
  };
  qsa('[data-experience-form-open]').forEach((b) => b.addEventListener('click', openForm));
  qsa('[data-experience-form-close]').forEach((b) => b.addEventListener('click', closeForm));

  const modal = modalId ? document.getElementById(modalId) : null;
  if (modal) {
    // Keep modal in document root to avoid sticky/section stacking contexts.
    if (modal.parentElement !== document.body) {
      document.body.appendChild(modal);
    }

    const iframe = modal.querySelector('iframe');
    const filloutAllowedUrlParams = [
      'date',
      'location',
      'type',
      'offering',
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'gclid',
      'fbclid',
      'msclkid'
    ];

    const getFilteredUrlParams = () => {
      const out = {};
      const current = new URLSearchParams(window.location.search || '');
      filloutAllowedUrlParams.forEach((key) => {
        const value = (current.get(key) || '').trim();
        if (value) out[key] = value;
      });
      return out;
    };

    const buildSubmissionParams = () => {
      const postalValue = postalInput ? postalInput.value.trim() : '';
      const selectedDateInput = qs('[data-date-picker] .product-form__date-radios input[type="radio"]:checked');
      const selectedDate = selectedDateInput ? selectedDateInput.value : '';
      const totalPrice = (qs('[data-exp-price-total]') || {}).textContent || '';
      const selectedPeople = String(getPersons());
      const selectedWineArrangement = String(wineCount);
      const selectedKidsMenu = String(kidsCount);
      const travelCostFormatted = fmt(Math.round(travelCost * 100));

      const params = new URLSearchParams({
        datum: formatDateForSubmission(selectedDate),
        aantal_personen: selectedPeople,
        wine_arrangement: selectedWineArrangement,
        kids_menu: selectedKidsMenu,
        prijs_indicatie: totalPrice.trim(),
        postcode: postalValue,
        reiskosten: travelCostFormatted,
        travel_cost: travelCostFormatted,
        product_title: String(config.productTitle || ''),
        chef_name: String(config.chefName || ''),
        chef_phone_number: String(config.chefPhoneNumber || ''),
        chef_email: String(config.chefEmail || '')
      });

      Object.entries(getFilteredUrlParams()).forEach(([key, value]) => {
        params.append(`url_${key}`, value);
      });

      return params;
    };

    const buildIframeUrl = () => {
      if (!iframe || !iframe.dataset.src) return '';
      const url = new URL(iframe.dataset.src, window.location.origin);
      const submissionParams = buildSubmissionParams();
      submissionParams.forEach((value, key) => {
        url.searchParams.set(key, value);
      });
      return url.toString();
    };

    const openModal = () => {
      document.body.classList.remove('experience-form-open');
      closePartyPanel();
      document.body.classList.add('experience-fillout-open');
      if (iframe && iframe.dataset.src) {
        iframe.src = buildIframeUrl();
      }
      modal.classList.add('experience-modal--open');
      modal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    };
    const closeModal = () => {
      modal.classList.remove('experience-modal--open');
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('experience-fillout-open');
      closeForm();
      closePartyPanel();
      closeCalendarPopup();
      document.body.style.overflow = '';
    };
    qsa('[data-experience-modal-open]').forEach((b) => b.addEventListener('click', openModal));
    modal.querySelectorAll('[data-experience-modal-close]').forEach((b) => b.addEventListener('click', closeModal));
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('experience-modal--open')) closeModal();
    });
  }
})();
