/**
 * Main upsell: +/- quantity selector, read more/less.
 * Updates the main ProductSubmitButton price display to include main + upsell total when qty > 0.
 */
(function () {
  function formatMoney(cents, currency, locale) {
    if (!currency || !locale) return '';
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: currency,
      }).format(cents / 100);
    } catch (_) {
      return '';
    }
  }

  function updateMainButtonPrice(wrapper) {
    const sectionId = wrapper.dataset.sectionId;
    const productForm = wrapper.closest('product-info')?.querySelector('product-form');
    const priceSpan = productForm?.querySelector('[data-product-price]');
    if (!priceSpan || !sectionId) return;

    const mainPrice = parseInt(productForm?.dataset.mainVariantPrice || '0', 10);
    const upsellPrice = parseInt(wrapper.dataset.upsellPrice || '0', 10);
    const qty = parseInt(wrapper.querySelector('[data-upsell-quantity]')?.textContent || '0', 10);
    const currency = wrapper.dataset.currency || 'EUR';
    const locale = wrapper.dataset.locale || 'nl';

    const totalCents = mainPrice + qty * upsellPrice;
    priceSpan.textContent = formatMoney(totalCents, currency, locale) || priceSpan.textContent;
  }

  function initUpsell(wrapper) {
    if (!wrapper || wrapper.dataset.initialized === 'true') return;
    const qtyEl = wrapper.querySelector('[data-upsell-quantity]');
    const minusBtn = wrapper.querySelector('[data-upsell-minus]');
    const plusBtn = wrapper.querySelector('[data-upsell-plus]');
    const qtyInput = wrapper.querySelector('input[name="properties[Upsell Quantity]"]');
    const priceInput = wrapper.querySelector('input[name="properties[Upsell Price]"]');
    const pricePerItem = parseInt(wrapper.dataset.upsellPrice || '0', 10);

    function updateQty(qty) {
      const n = Math.max(0, parseInt(qty, 10) || 0);
      if (qtyEl) qtyEl.textContent = n;
      if (qtyInput) qtyInput.value = String(n);
      if (priceInput) priceInput.value = String(n * pricePerItem);
      syncUpsellMinusState(n);
      updateMainButtonPrice(wrapper);
    }

    function syncUpsellMinusState(qty) {
      if (!minusBtn) return;
      const atMin = qty <= 0;
      minusBtn.disabled = atMin;
      minusBtn.classList.toggle('disabled', atMin);
    }

    if (minusBtn) {
      minusBtn.addEventListener('click', function () {
        if (minusBtn.disabled) return;
        const curr = parseInt(qtyEl?.textContent || '0', 10);
        updateQty(curr - 1);
      });
    }
    if (plusBtn) {
      plusBtn.addEventListener('click', function () {
        const curr = parseInt(qtyEl?.textContent || '0', 10);
        updateQty(curr + 1);
      });
    }

    const readMoreBtn = wrapper.querySelector('[data-upsell-read-more]');
    const descEl = wrapper.querySelector('[data-upsell-description]');
    if (readMoreBtn && descEl) {
      readMoreBtn.addEventListener('click', function () {
        const expanded = !descEl.classList.contains('upsell-box__desc--expanded');
        descEl.classList.toggle('upsell-box__desc--truncated', !expanded);
        descEl.classList.toggle('upsell-box__desc--expanded', expanded);
        readMoreBtn.setAttribute('aria-expanded', expanded);
        readMoreBtn.textContent = expanded ? readMoreBtn.dataset.less : readMoreBtn.dataset.more;
      });
    }

    if (window.PUB_SUB_EVENTS?.variantChange && typeof subscribe === 'function') {
      subscribe(window.PUB_SUB_EVENTS.variantChange, function (event) {
        if (event?.data?.sectionId !== wrapper.dataset.sectionId) return;
        if (event?.data?.variant?.price != null) {
          const pf = wrapper.closest('product-info')?.querySelector('product-form');
          if (pf) pf.dataset.mainVariantPrice = String(event.data.variant.price);
        }
        updateMainButtonPrice(wrapper);
      });
    }

    syncUpsellMinusState(parseInt(qtyEl?.textContent || '0', 10));
    updateMainButtonPrice(wrapper);
    wrapper.dataset.initialized = 'true';
  }

  function initAll() {
    document.querySelectorAll('.product-main-upsell[data-product-form-id]').forEach(initUpsell);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }
  document.addEventListener('shopify:section:load', function (e) {
    e.target.querySelectorAll('.product-main-upsell[data-product-form-id]').forEach(initUpsell);
  });
})();
