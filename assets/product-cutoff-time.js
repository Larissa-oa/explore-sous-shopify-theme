/**
 * Premium product delivery cutoff line; reads selected date from [data-date-picker] (same as calendar sync).
 */
(function () {
  function parseDateStr(str) {
    const s = String(str || '').trim();
    const dmy = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (dmy) return new Date(+dmy[3], +dmy[2] - 1, +dmy[1]);
    const ymd = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (ymd) return new Date(+ymd[1], +ymd[2] - 1, +ymd[3]);
    return null;
  }

  function getSelectedDeliveryDate(productInfo) {
    const picker = productInfo.querySelector('[data-date-picker]');
    if (!picker) return null;
    const checked = picker.querySelector('.product-form__date-radios input[type="radio"]:checked');
    const input = picker.querySelector('.product-form__date-input');
    const raw =
      checked && !checked.classList.contains('disabled') ? checked.value : input ? input.value : '';
    return parseDateStr(raw);
  }

  function normalizePartnerId(id) {
    const s = String(id || '');
    const m = s.match(/(\d{6,})$/);
    return m ? m[1] : s;
  }

  function readConfig(sectionId) {
    const el = document.getElementById(`ProductCutoffConfig-${sectionId}`);
    if (!el || !el.textContent) return null;
    try {
      return JSON.parse(el.textContent);
    } catch {
      return null;
    }
  }

  function findLatestCutoff(selectedDate, cutoffTimes, vendorPartnerId) {
    const now = new Date();
    const selectedMonth = selectedDate.getMonth();
    const selectedDay = selectedDate.getDate();
    const selectedYear = selectedDate.getFullYear();

    if (selectedMonth === 11 && (selectedDay === 24 || selectedDay === 25 || selectedDay === 26)) {
      const christmasCutoff = new Date(selectedYear, 11, 21, 23, 0, 0, 0);
      if (christmasCutoff > now) return christmasCutoff;
    }

    const vendorId = normalizePartnerId(vendorPartnerId);
    const gap = vendorId === '631625089366' ? 2 : 1;
    let latestCutoff = null;
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    for (const day of dayNames) {
      const cutoffTimeValue = cutoffTimes[day];
      if (!cutoffTimeValue) continue;
      const cutoffParts = String(cutoffTimeValue).split(':');
      const cutoffHour = parseInt(cutoffParts[0], 10);
      const cutoffMinute = parseInt(cutoffParts[1], 10);
      if (Number.isNaN(cutoffHour) || Number.isNaN(cutoffMinute)) continue;

      const cutoffDate = new Date(selectedDate);
      cutoffDate.setDate(cutoffDate.getDate() - gap);
      cutoffDate.setHours(cutoffHour, cutoffMinute, 0, 0);

      const dayIndex = dayNames.indexOf(day);
      const currentDayIndex = cutoffDate.getDay();
      const dayDiff = (currentDayIndex + 7 - dayIndex) % 7;
      cutoffDate.setDate(cutoffDate.getDate() - dayDiff);

      if (cutoffDate < selectedDate && cutoffDate > now) {
        if (!latestCutoff || cutoffDate > latestCutoff) latestCutoff = cutoffDate;
      }
    }
    return latestCutoff;
  }

  function formatDeliveryDate(selectedDate, locale) {
    const loc = locale === 'nl' ? 'nl-NL' : 'en-GB';
    const weekday = selectedDate.toLocaleDateString(loc, { weekday: 'long' });
    const cap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    const rest = selectedDate.toLocaleDateString(loc, { day: 'numeric', month: 'short' });
    return { weekday: cap, paren: `(${rest})` };
  }

  function formatCutoffPillLong(cutoffTime, locale) {
    const loc = locale === 'nl' ? 'nl-NL' : 'en-GB';
    const day = cutoffTime.toLocaleDateString(loc, { weekday: 'long' });
    const cap = day.charAt(0).toUpperCase() + day.slice(1);
    const t =
      String(cutoffTime.getHours()).padStart(2, '0') +
      ':' +
      String(cutoffTime.getMinutes()).padStart(2, '0');
    return `${cap} ${t}`;
  }

  function setDefaultLine(root, show) {
    root.querySelector('[data-cutoff-line]').hidden = !show;
    root.querySelector('[data-cutoff-message]').hidden = show;
  }

  function updateOne(root) {
    const sectionId = root.dataset.sectionId;
    const cfg = readConfig(sectionId);
    const productInfo = root.closest('product-info');
    if (!cfg || !productInfo) return;

    const { cutoffTimes, vendorPartnerId, locale, strings } = cfg;
    const selectedDate = getSelectedDeliveryDate(productInfo);
    const line = root.querySelector('[data-cutoff-line]');
    const msg = root.querySelector('[data-cutoff-message]');
    const prefixEl = root.querySelector('[data-cutoff-prefix]');
    const midEl = root.querySelector('[data-cutoff-mid]');
    const deliveryEl = root.querySelector('[data-cutoff-delivery]');
    const pill = root.querySelector('[data-cutoff-pill]');
    const countdownEl = root.querySelector('[data-cutoff-countdown]');

    if (!selectedDate) {
      root.hidden = true;
      return;
    }

    const now = new Date();
    const selectedMonth = selectedDate.getMonth();
    const selectedDay = selectedDate.getDate();

    if (selectedMonth === 11 && selectedDay === 24) {
      setDefaultLine(root, false);
      msg.innerHTML = strings.christmasDec24 || '';
      msg.hidden = false;
      root.hidden = false;
      deliveryEl.classList.remove('product-cutoff__date--alert');
      return;
    }
    if (selectedMonth === 11 && (selectedDay === 25 || selectedDay === 26)) {
      setDefaultLine(root, false);
      msg.innerHTML = strings.christmasDec25_26 || '';
      msg.hidden = false;
      root.hidden = false;
      deliveryEl.classList.remove('product-cutoff__date--alert');
      return;
    }

    setDefaultLine(root, true);
    msg.innerHTML = '';
    deliveryEl.classList.remove('product-cutoff__date--alert');

    const cutoffTime = findLatestCutoff(selectedDate, cutoffTimes, vendorPartnerId);
    const delivery = formatDeliveryDate(selectedDate, locale);
    deliveryEl.textContent = `${delivery.weekday} ${delivery.paren}`;

    if (!cutoffTime) {
      deliveryEl.classList.remove('product-cutoff__date--alert');
      root.hidden = true;
      return;
    }

    const timeLeft = cutoffTime - now;
    root.hidden = false;

    if (timeLeft > 0 && timeLeft <= 86400000) {
      const hours = Math.floor((timeLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));
      deliveryEl.classList.remove('product-cutoff__date--alert');
      prefixEl.textContent = strings.orderWithin || '';
      midEl.textContent = strings.toReceive || '';
      pill.hidden = false;
      if (locale === 'nl') {
        countdownEl.textContent = `${hours} u ${minutes} min`;
      } else {
        countdownEl.textContent = `${hours}h ${minutes}m`;
      }
    } else if (timeLeft > 86400000) {
      deliveryEl.classList.remove('product-cutoff__date--alert');
      prefixEl.textContent = strings.orderBy || '';
      midEl.textContent = strings.toReceive || '';
      pill.hidden = false;
      countdownEl.textContent = formatCutoffPillLong(cutoffTime, locale);
    } else {
      prefixEl.textContent = '';
      midEl.textContent = '';
      pill.hidden = true;
      countdownEl.textContent = '';
      deliveryEl.textContent = strings.cutoffPassed || '';
      deliveryEl.classList.add('product-cutoff__date--alert');
    }
  }

  function bind(root) {
    if (root.dataset.cutoffBound === '1') return;
    const productInfo = root.closest('product-info');
    if (!productInfo) return;
    root.dataset.cutoffBound = '1';
    productInfo.addEventListener('change', (e) => {
      const t = e.target;
      if (t && t.matches && t.matches('.product-form__date-radios input[type="radio"]')) {
        window.requestAnimationFrame(() => updateOne(root));
      }
    });
  }

  function initAll() {
    document.querySelectorAll('[data-product-cutoff]').forEach((root) => {
      bind(root);
      updateOne(root);
      if (root.dataset.cutoffInterval === '1') return;
      root.dataset.cutoffInterval = '1';
      window.setInterval(() => updateOne(root), 1000);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
})();
