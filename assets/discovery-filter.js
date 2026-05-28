/**
 * DiscoveryFilter — pure client-side filter logic.
 * No DOM side-effects; every function is a pure predicate or state reader.
 * Loaded before discovery.js and exposed as window.DiscoveryFilter.
 */
(function () {
  'use strict';

  /** Single source for pickup/dine-in distance filter (km). */
  const LOCATION_RADIUS_KM = 15;

  function createEmptyState() {
    return {
      menuType: [],
      cuisine: [],
      level: [],
      region: [],
      extraTag: [],
      vendorPriceTier: [],
      vendorMichelin: [],
    };
  }

  function toLowerList(raw, separator) {
    return (raw || '')
      .toLowerCase()
      .split(separator)
      .map((v) => v.trim())
      .filter(Boolean);
  }

  /**
   * Reads all active inputs from the filter form into a plain state object.
   * Called once per "Apply" click so the rest of the logic stays DOM-free.
   */
  function getFilterState(form) {
    // cuisine  = custom.cuisine_type metafield (menubox) OR custom.cuisine_type_experiences (privatechef)
    // extraTag = fallback tag-based filters for generic "filter-*" checkboxes
    // region   = custom.place metafield (privatechef)
    const state = createEmptyState();
    const g   = (sel) => form.querySelector(sel);
    const gv  = (sel) => (g(sel)?.value || '').trim();

    if (gv('[data-discovery-filter="price-min"]')) state.priceMin = parseFloat(gv('[data-discovery-filter="price-min"]'));
    if (gv('[data-discovery-filter="price-max"]')) state.priceMax = parseFloat(gv('[data-discovery-filter="price-max"]'));
    if (gv('[data-discovery-filter="vendor"]'))    state.vendor   = gv('[data-discovery-filter="vendor"]').toLowerCase();
    if (gv('[data-discovery-filter="aantal"]'))    state.aantal   = gv('[data-discovery-filter="aantal"]').toLowerCase();

    form.querySelectorAll('input[type="checkbox"]:checked').forEach(cb => {
      const name = (cb.getAttribute('name') || cb.name || '').toLowerCase();
      const val  = (cb.value || '').toLowerCase();
      if (!val) return;
      if      (name === 'menu_type' || name.includes('filter.type'))  state.menuType.push(val);
      else if (name === 'cuisine')                                     state.cuisine.push(val);
      else if (name === 'vendor_price_tier')                           state.vendorPriceTier.push(val);
      else if (name === 'vendor_michelin')                            state.vendorMichelin.push(val);
      else if (name.includes('menu_difficulty') || name === 'niveau') state.level.push(val);
      else if (name === 'region')                                      state.region.push(val);
      else if (name.startsWith('filter'))                              state.extraTag.push(val);
    });

    return state;
  }

  /** Returns true when at least one filter dimension has a value. */
  function isFilterStateActive(state) {
    const st = Object.assign(createEmptyState(), state || {});
    return !!(
      st.priceMin != null || st.priceMax != null ||
      st.vendor   || st.aantal ||
      st.menuType.length || st.cuisine.length || st.level.length ||
      st.region.length || st.extraTag.length ||
      st.vendorPriceTier.length || st.vendorMichelin.length
    );
  }

  /**
   * Returns true if `item` satisfies every active filter dimension.
   *
   * Rules:
   *  - An empty array for any dimension means "no restriction" (always passes).
   *  - String attributes (cuisine, menu-type, etc.) are split on "," so a product
   *    with multiple metafield values like "Italiaans,Aziatisch" works correctly.
   *  - pipe-separated product tags are used as a fallback when a dedicated
   *    attribute is empty.
   *  - Vendor is an exact match (case-insensitive).
   *  - Price is in Shopify cents (integer).
   */
  function itemMatchesSidebarFilter(item, state) {
    const st = Object.assign(createEmptyState(), state || {});
    if (!isFilterStateActive(st)) return true;

    const price = parseInt(
      item.getAttribute('data-discovery-filter-price') ||
      item.getAttribute('data-discovery-price') ||
      '0',
      10
    );
    if (st.priceMin != null && price < Math.round(st.priceMin * 100)) return false;
    if (st.priceMax != null && price > Math.round(st.priceMax * 100)) return false;

    if (st.vendor && (item.getAttribute('data-discovery-vendor') || '').toLowerCase() !== st.vendor) return false;

    const tags = toLowerList(item.getAttribute('data-discovery-tags'), '|');

    if (st.aantal) {
      const antal = (item.getAttribute('data-discovery-aantal') || '').toLowerCase();
      if (antal !== st.aantal && !tags.includes(st.aantal)) return false;
    }

    // Split on commas or pipes (multi-value metafields; vendor grid uses pipe).
    const attrVals = (attr) => {
      const raw = (item.getAttribute(attr) || '').toLowerCase();
      return raw.split(/[,|]+/).map((v) => v.trim()).filter(Boolean);
    };
    const matchesAny = (arr, attr) => {
      if (!arr.length) return true;
      const vals = attrVals(attr);
      return arr.some(v => vals.includes(v) || tags.includes(v));
    };
    const matchesTier = (arr, attr) => {
      if (!arr.length) return true;
      const vals = attrVals(attr);
      return arr.some((v) => vals.includes(v));
    };

    if (!matchesAny(st.menuType, 'data-discovery-menu-type')) return false;
    // cuisine: menubox/privatechef product metafields, or pickup/dine-in collection custom.filters (same as vendor grid)
    if (!matchesAny(st.cuisine, 'data-discovery-cuisine')) return false;
    if (!matchesTier(st.vendorPriceTier, 'data-discovery-vendor-price')) return false;
    if (!matchesTier(st.vendorMichelin, 'data-discovery-vendor-michelin')) return false;
    if (!matchesAny(st.level, 'data-discovery-level')) return false;
    // generic tag-backed checkbox filters
    if (st.extraTag.length && !st.extraTag.some(v => tags.includes(v))) return false;
    if (!matchesAny(st.region,   'data-discovery-region'))    return false;

    return true;
  }

  /**
   * Returns true if the item is available on the given YYYY-MM-DD date string.
   */
  function productHasDate(item, dateStr) {
    if (!dateStr || dateStr.length < 10) return true;
    const datesAttr = (item.getAttribute('data-discovery-available-dates') || '').trim();
    if (!datesAttr) return true;
    if (datesAttr === 'pending') return false; 
    const want = dateStr.slice(0, 10);
    const list = datesAttr.split(',').map((s) => s.trim().slice(0, 10)).filter(Boolean);
    if (list.includes(want)) return true;
    const [y, m, d] = want.split('-');
    return y && m && d ? list.includes(`${d}-${m}-${y}`) : false;
  }

  function panelUsesDateFilter(panelName) {
    return panelName === 'delivery-menubox' || panelName === 'delivery-shop' || panelName === 'privatechef';
  }

  function matchesDate(item, panelName, dateStr) {
    if (!panelUsesDateFilter(panelName)) return true;
    return productHasDate(item, dateStr);
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    const toRad = (d) => (d * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  /**
   * Pickup/dine-in: search location is geocoded to lat/lng; compared to data-discovery-lat/lng
   * (from custom.latitude_longitude or vendor_address). Radius matches LOCATION_RADIUS_KM.
   * Until geocode completes, show all cards (no substring matching).
   */
  function matchesLocationWithCoords(item, panelName, locationStr, locationCoords) {
    if (panelName !== 'pickup' && panelName !== 'dinein') return true;
    const raw = (locationStr || '').trim();
    if (!raw) return true;
    if (!locationCoords || typeof locationCoords.lat !== 'number' || typeof locationCoords.lng !== 'number') {
      return true;
    }
    const lat = parseFloat(item.getAttribute('data-discovery-lat') || '');
    const lng = parseFloat(item.getAttribute('data-discovery-lng') || '');
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
    return haversineKm(locationCoords.lat, locationCoords.lng, lat, lng) <= LOCATION_RADIUS_KM;
  }

  function matchesAll(item, panelName, sidebarState, dateStr, locationStr, locationCoords) {
    return itemMatchesSidebarFilter(item, sidebarState || {}) &&
      matchesDate(item, panelName, dateStr) &&
      matchesLocationWithCoords(item, panelName, locationStr, locationCoords);
  }

  window.DiscoveryFilter = {
    createEmptyState,
    getFilterState,
    isFilterStateActive,
    itemMatchesSidebarFilter,
    productHasDate,
    panelUsesDateFilter,
    matchesDate,
    matchesLocationWithCoords,
    LOCATION_RADIUS_KM,
    matchesAll
  };
})();
