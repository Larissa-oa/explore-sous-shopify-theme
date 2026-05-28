/* Vendor collection grid — filters, search, pagination. */
(function () {
  'use strict';

  const $$ = (root, sel) => Array.from(root.querySelectorAll(sel));

  /** Up to 5 page number links; mirrors the previous inline script window logic. */
  function pageLinkWindow(currentPage, totalPages) {
    const rangeStart = Math.max(1, currentPage - 2);
    const rangeEnd = Math.min(totalPages, rangeStart + 4);
    return { start: Math.max(1, rangeEnd - 4), end: rangeEnd };
  }

  function attrQuote(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  }

  function arrowLi(caretHtml, { dataAttr, itemModifier, disabled, label }) {
    const d = disabled ? ' aria-disabled="true"' : '';
    return `<li><a href="#" class="pagination__item ${itemModifier} pagination__item-arrow link motion-reduce" ${dataAttr} aria-label="${attrQuote(label)}"${d}>${caretHtml}</a></li>`;
  }

  function renderPaginationList(currentPage, totalPages, caretHtml, labels) {
    const { prev, next } = labels;
    let html = arrowLi(caretHtml, {
      dataAttr: 'data-page-prev',
      itemModifier: 'pagination__item--next',
      disabled: currentPage <= 1,
      label: prev,
    });
    const { start, end } = pageLinkWindow(currentPage, totalPages);
    for (let p = start; p <= end; p += 1) {
      html +=
        p === currentPage
          ? `<li><a role="link" aria-disabled="true" class="pagination__item pagination__item--current light" aria-current="page" aria-label="Page ${p}">${p}</a></li>`
          : `<li><a href="#" class="pagination__item link" data-page-number="${p}" aria-label="Page ${p}">${p}</a></li>`;
    }
    html += arrowLi(caretHtml, {
      dataAttr: 'data-page-next',
      itemModifier: 'pagination__item--prev',
      disabled: currentPage >= totalPages,
      label: next,
    });
    return html;
  }

  function initVendorGrid(section) {
    if (section.hasAttribute('data-vendor-grid-ready')) return;
    section.setAttribute('data-vendor-grid-ready', '');

    const itemsPerPage = parseInt(section.getAttribute('data-items-per-page') || '24', 10);
    const caretTpl = section.querySelector('template[data-vendor-grid-caret]');
    const caretHtml = caretTpl ? caretTpl.innerHTML.trim() : '';
    const paginationLabels = {
      prev: section.dataset.i18nPaginationPrev || 'Previous',
      next: section.dataset.i18nPaginationNext || 'Next',
    };

    const items = $$(section, '[data-vendor-item]');
    const cuisineChecks = $$(section, '[data-filter-cuisine]');
    const priceChecks = $$(section, '[data-filter-price]');
    const michelinChecks = $$(section, '[data-filter-michelin]');
    const checksByClearScope = {
      cuisine: cuisineChecks,
      more: priceChecks.concat(michelinChecks),
    };

    const searchInput = section.querySelector('[data-filter-search]');
    const countText = section.querySelector('[data-filter-count-text]');
    const emptyState = section.querySelector('[data-vendor-empty]');
    const paginationList = section.querySelector('[data-pagination-list]');
    const backdrop = section.querySelector('[data-filters-backdrop]');
    const popovers = $$(section, '[data-popover]');

    const chipCuisine = section.querySelector('[data-filter-chip="cuisine"]');
    const chipMore = section.querySelector('[data-filter-chip="more"]');
    const chips = [
      [chipCuisine, section.querySelector('[data-chip-count="cuisine"]')],
      [chipMore, section.querySelector('[data-chip-count="more"]')],
    ];

    let currentPage = 1;

    const checkedValues = (checks) =>
      new Set(checks.filter((c) => c.checked).map((c) => c.value.toLowerCase()));
    const splitPipe = (raw) => (raw || '').split('|').map((v) => v.trim().toLowerCase()).filter(Boolean);
    const indexedItems = items.map((el) => ({
      el,
      title: (el.dataset.title || '').toLowerCase(),
      cuisine: splitPipe(el.dataset.cuisine),
      price: splitPipe(el.dataset.price),
      michelin: splitPipe(el.dataset.michelin),
    }));

    const setChip = (chip, badge, count) => {
      if (!chip || !badge) return;
      chip.classList.toggle('discovery__header-chip--active', count > 0);
      badge.hidden = count === 0;
      badge.textContent = count > 0 ? String(count) : '';
    };

    const applyFilters = () => {
      const selectedCuisine = checkedValues(cuisineChecks);
      const selectedPrice = checkedValues(priceChecks);
      const selectedMichelin = checkedValues(michelinChecks);
      const q = (searchInput?.value || '').trim().toLowerCase();

      const visible = [];
      for (const item of indexedItems) {
        const { cuisine, price, michelin, title, el } = item;

        const ok =
          (selectedCuisine.size === 0 || cuisine.some((v) => selectedCuisine.has(v))) &&
          (selectedPrice.size === 0 || price.some((v) => selectedPrice.has(v))) &&
          (selectedMichelin.size === 0 || michelin.some((v) => selectedMichelin.has(v))) &&
          (q.length === 0 || title.includes(q));

        if (ok) visible.push(el);
      }

      const totalPages = Math.max(1, Math.ceil(visible.length / itemsPerPage));
      currentPage = Math.min(Math.max(1, currentPage), totalPages);

      const start = (currentPage - 1) * itemsPerPage;
      const windowItems = new Set(visible.slice(start, start + itemsPerPage));
      for (const item of items) {
        item.hidden = !windowItems.has(item);
      }

      if (countText) {
        const filtered =
          selectedCuisine.size > 0 || selectedPrice.size > 0 || selectedMichelin.size > 0 || q.length > 0;
        countText.textContent = filtered
          ? `${visible.length} vendors out of ${items.length}`
          : `${items.length} vendors`;
      }
      if (emptyState) emptyState.hidden = visible.length !== 0;

      if (paginationList) {
        paginationList.innerHTML = renderPaginationList(
          currentPage,
          totalPages,
          caretHtml,
          paginationLabels
        );
      }

      setChip(...chips[0], selectedCuisine.size);
      setChip(...chips[1], selectedPrice.size + selectedMichelin.size);
    };

    searchInput?.addEventListener('input', () => {
      currentPage = 1;
      applyFilters();
    });

    paginationList?.addEventListener('click', (e) => {
      const prev = e.target.closest('[data-page-prev]');
      const next = e.target.closest('[data-page-next]');
      const num = e.target.closest('[data-page-number]');
      if (!prev && !next && !num) return;
      e.preventDefault();
      if (prev && !prev.hasAttribute('aria-disabled')) currentPage -= 1;
      else if (next && !next.hasAttribute('aria-disabled')) currentPage += 1;
      else if (num) {
        const n = Number(num.getAttribute('data-page-number'));
        if (!Number.isNaN(n)) currentPage = n;
      } else return;
      applyFilters();
    });

    const closePopovers = () => {
      for (const pop of popovers) pop.classList.remove('is-open');
      chipCuisine?.setAttribute('aria-expanded', 'false');
      chipMore?.setAttribute('aria-expanded', 'false');
      backdrop?.classList.remove('is-open');
    };

    section.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-filter-chip]');
      if (!chip) return;
      e.stopPropagation();
      const key = chip.dataset.filterChip;
      const target = section.querySelector(`[data-popover="${key}"]`);
      if (!target) return;
      const opening = !target.classList.contains('is-open');
      closePopovers();
      if (opening) {
        target.classList.add('is-open');
        chip.setAttribute('aria-expanded', 'true');
        backdrop?.classList.add('is-open');
      }
    });

    backdrop?.addEventListener('click', closePopovers);
    section.querySelectorAll('[data-modal-close]').forEach((btn) => btn.addEventListener('click', closePopovers));

    section.querySelectorAll('[data-filters-clear]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const scope = btn.getAttribute('data-filters-clear');
        (checksByClearScope[scope] || []).forEach((c) => {
          c.checked = false;
        });
        currentPage = 1;
        applyFilters();
        closePopovers();
      });
    });

    section.querySelectorAll('[data-filters-apply]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        currentPage = 1;
        applyFilters();
        closePopovers();
      });
    });

    document.addEventListener('click', (e) => {
      if (!section.contains(e.target)) closePopovers();
    });

    applyFilters();
  }

  function boot() {
    $$(document, '[data-vendor-grid-section]').forEach((el) => initVendorGrid(el));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
