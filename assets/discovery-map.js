/**
 * Discovery Map – visual pins only; never drives the vendor grid.
 * Card filtering: geocoded search point vs collection metafields (see discovery-filter).
 */
(function () {
  'use strict';

  const GEOCODE_URL = 'https://nominatim.openstreetmap.org/search';
  const NOMINATIM_OPTIONS = { format: 'json', limit: 1, countrycodes: 'nl' };
  const GEOCODE_BATCH_SIZE = 3;
  const GEOCODE_BATCH_DELAY_MS = 150;
  const MAP_AUTO_FIT_MAX_ZOOM = 12;
  /** Tighter zoom when framing search point + in-radius vendors only */
  const MAP_SEARCH_FIT_MAX_ZOOM = 14;
  const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
  const GEO_CACHE_PREFIX = 'sous:geo:v1:';
  const MAPBOX_DEFAULT_STYLE = (window.SousMapboxShared && window.SousMapboxShared.MAPBOX_DEFAULT_STYLE)
    || 'mapbox://styles/mapbox/standard';

  function getCache(key) {
    try {
      const raw = window.localStorage.getItem(`${GEO_CACHE_PREFIX}${key}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.expiresAt) return null;
      if (Date.now() > parsed.expiresAt) {
        window.localStorage.removeItem(`${GEO_CACHE_PREFIX}${key}`);
        return null;
      }
      return parsed.value ?? null;
    } catch (_err) {
      return null;
    }
  }

  function setCache(key, value) {
    try {
      const payload = {
        expiresAt: Date.now() + GEO_CACHE_TTL_MS,
        value
      };
      window.localStorage.setItem(`${GEO_CACHE_PREFIX}${key}`, JSON.stringify(payload));
    } catch (_err) {
      /* localStorage unavailable/full - skip caching */
    }
  }

  function reverseGeocode(lat, lng) {
    const cacheKey = `reverse:${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`;
    const cached = getCache(cacheKey);
    if (cached) return Promise.resolve(cached);

    return fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`, {
      headers: { Accept: 'application/json' }
    })
      .then(r => r.json())
      .then(data => {
        const a = data?.address;
        if (!a) return null;
        const pc = a.postcode || '';
        const city = a.city || a.town || a.village || a.municipality || a.state || '';
        const label = [pc, city].filter(Boolean).join(' ') || null;
        if (label) setCache(cacheKey, label);
        return label;
      })
      .catch(() => null);
  }

  function geocode(query) {
    if (!query || typeof query !== 'string') return Promise.resolve(null);
    const q = query.trim();
    if (!q) return Promise.resolve(null);
    const cacheKey = `forward:${q.toLowerCase()}`;
    const cached = getCache(cacheKey);
    if (cached && typeof cached.lat === 'number' && typeof cached.lng === 'number') {
      return Promise.resolve(cached);
    }

    const params = new URLSearchParams({ ...NOMINATIM_OPTIONS, q: q + ' Netherlands' });
    return fetch(`${GEOCODE_URL}?${params}`, {
      headers: { Accept: 'application/json' }
    })
      .then(r => r.json())
      .then(data => {
        if (!data || !data[0]) return null;
        const result = { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
        if (!isNaN(result.lat) && !isNaN(result.lng)) setCache(cacheKey, result);
        return result;
      })
      .catch(() => null);
  }

  function createMarkerElement(kind = 'vendor') {
    if (window.SousMapboxShared && typeof window.SousMapboxShared.createMarkerElement === 'function') {
      return window.SousMapboxShared.createMarkerElement(
        kind,
        `discovery-map__marker discovery-map__marker--${kind === 'user' ? 'user' : 'vendor'}`
      );
    }
    const fallback = document.createElement('span');
    fallback.className = `discovery-map__marker discovery-map__marker--${kind === 'user' ? 'user' : 'vendor'}`;
    return fallback;
  }

  function ensureMapboxAssets() {
    if (window.SousMapboxShared && typeof window.SousMapboxShared.ensureMapboxAssets === 'function') {
      return window.SousMapboxShared.ensureMapboxAssets();
    }
    return Promise.reject(new Error('Mapbox shared utilities are unavailable'));
  }

  function parseAddr(addr) {
    if (!addr) return null;
    const shared = window.SousMapboxShared;
    if (!shared || typeof shared.parseLatLng !== 'function') return null;
    const o = shared.parseLatLng(addr);
    return o ? [o.lat, o.lng] : null;
  }

  function buildPopupHtml(m) {
    const title = m.title || '';
    const url = m.url || '#';
    const address = (typeof m.address === 'string' ? m.address.trim() : '') || '';
    const img = m.image || '';

    const imgHtml = img
      ? `<div class="discovery-map__popup-image-wrap"><img src="${img}" alt="${title}" loading="lazy" class="discovery-map__popup-image"></div>`
      : '';

    const addrHtml = address
      ? `<div class="discovery-map__popup-address">${address}</div>`
      : '';

    return `<a href="${url}" class="discovery-map__popup-link"><div class="discovery-map__popup">${imgHtml}<div class="discovery-map__popup-text"><div class="discovery-map__popup-title">${title}</div>${addrHtml}</div></div></a>`;
  }

  class DiscoveryMap {
    constructor(el, opts = {}) {
      this.el = el;
      this.container = opts.container || el.closest('[data-discovery]') || document;
      this.markers = [];
      this.userMarker = null;
      this.onReady = opts.onReady || (() => {});
      this.defaultCenter = opts.defaultCenter || [52.37, 4.89];
      this.defaultZoom = opts.defaultZoom || 8;
      this.panel = opts.panel || el.getAttribute('data-discovery-map-panel') || '';
    }

    getMarkersData() {
      const script = this.el.querySelector('script[data-discovery-map-markers]');
      try { return JSON.parse(script?.textContent || '[]'); } catch { return []; }
    }

    getCoordSync(m) {
      if (m.lat != null && m.lng != null && !isNaN(Number(m.lat)) && !isNaN(Number(m.lng))) {
        return [Number(m.lat), Number(m.lng)];
      }
      return parseAddr(m.address);
    }

    getAddressString(m) {
      const a = m.address;
      if (typeof a === 'string' && a.trim()) return a.trim();
      if (a && typeof a === 'object' && (a.address1 || a.address2 || a.city || a.province || a.zip)) {
        return [a.address1, a.address2, a.city, a.province, a.zip].filter(Boolean).join(', ');
      }
      return null;
    }

    init() {
      ensureMapboxAssets().then(() => this.createMap()).catch(() => {});
    }

    createMap() {
      if (typeof window.mapboxgl === 'undefined' || this.map) return;
      const centerAttr = String(this.container.getAttribute('data-map-center') || '').trim();
      let center = Array.isArray(this.defaultCenter) ? this.defaultCenter.slice() : [52.37, 4.89];
      if (centerAttr) {
        const parts = centerAttr.split(',').map(s => parseFloat(String(s).trim()));
        if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) center = [parts[0], parts[1]];
      }
      const zoomAttr = parseInt(this.container.getAttribute('data-map-zoom') || '', 10);
      const zoom = !isNaN(zoomAttr) ? zoomAttr : this.defaultZoom;

      let initialUserCenter = null;
      const userLocAttr = (this.el.getAttribute('data-user-location') || this.container.getAttribute('data-user-location') || '').trim();
      const parsedUserLoc = parseAddr(userLocAttr);
      if (parsedUserLoc) {
        initialUserCenter = parsedUserLoc;
        center = parsedUserLoc;
      }

      const mapboxTokenRaw = (this.el.getAttribute('data-mapbox-token') || this.container.getAttribute('data-mapbox-token') || '').trim();
      const styleRaw = (this.el.getAttribute('data-mapbox-style') || this.container.getAttribute('data-mapbox-style') || MAPBOX_DEFAULT_STYLE).trim();
      const style = styleRaw || MAPBOX_DEFAULT_STYLE;
      const shared = window.SousMapboxShared;
      if (!shared || typeof shared.createMap !== 'function') return;
      this.map = shared.createMap({
        container: this.el,
        token: mapboxTokenRaw,
        style,
        center: { lat: center[0], lng: center[1] },
        zoom,
        scrollZoom: false,
        attributionControl: false,
        cooperativeGestures: true,
        showCompass: false,
        navigationControlPosition: 'top-left',
        compactAttribution: true
      });
      if (!this.map) return;
      const data = this.getMarkersData();
      const bounds = [];
      const withCoords = [];
      const toGeocode = [];

      data.forEach(m => {
        const coord = this.getCoordSync(m);
        const addrStr = this.getAddressString(m);
        if (coord) withCoords.push({ m, coord });
        else if (addrStr) toGeocode.push({ m, addrStr });
      });

      withCoords.forEach(({ m, coord }) => {
        this._addVendorMarker(m, coord, bounds);
      });

      const addMarkerFromGeocode = (m, coord) => {
        this._addVendorMarker(m, coord, bounds);
      };

      const runBatchGeocode = () => {
        if (!toGeocode.length) {
          setTimeout(() => { this.invalidateSize(); this.onReady(); }, 400);
          return;
        }

        let gIdx = 0;
        let running = 0;

        const finishGeocodeBatch = () => {
          setTimeout(() => { this.invalidateSize(); this.onReady(); }, 400);
        };

        const processNext = () => {
          while (running < GEOCODE_BATCH_SIZE && gIdx < toGeocode.length) {
            const { m, addrStr } = toGeocode[gIdx++];
            running++;
            geocode(addrStr)
              .then((coord) => {
                if (m && coord && typeof coord.lat === 'number' && typeof coord.lng === 'number') {
                  addMarkerFromGeocode(m, [coord.lat, coord.lng]);
                }
              })
              .catch(() => {})
              .finally(() => {
                running--;
                if (gIdx < toGeocode.length) {
                  setTimeout(processNext, GEOCODE_BATCH_DELAY_MS);
                } else if (running === 0) {
                  finishGeocodeBatch();
                }
              });
          }
        };
        processNext();
      };

      if (initialUserCenter) {
        this.addUserLocationPin(initialUserCenter[0], initialUserCenter[1]);
        this._fitUserAndAllVendors(initialUserCenter[0], initialUserCenter[1]);
      } else {
        /* All pins on map; default camera = Amsterdam (section data-map-center + overview zoom) */
        this.applyAmsterdamDefaultView();
      }

      const finishNoGeocode = () => {
        setTimeout(() => { this.invalidateSize(); this.onReady(); }, 400);
      };
      if (toGeocode.length > 0) setTimeout(() => runBatchGeocode(), 0);
      this.map.once('load', () => { if (!toGeocode.length) finishNoGeocode(); });
      this.map.once('error', () => { if (!toGeocode.length) finishNoGeocode(); });
    }

    showAllVendorMarkers() {
      this.markers.forEach((entry) => this._setMarkerVisible(entry, true));
    }

    /** No search: center on Amsterdam (theme), all pins stay on the map. */
    applyAmsterdamDefaultView() {
      if (!this.map) return;
      if (this.userMarker) {
        this.userMarker.remove();
        this.userMarker = null;
      }
      this.showAllVendorMarkers();
      const raw = String(this.container.getAttribute('data-map-center') || '52.37,4.89').trim();
      const parts = raw.split(',').map((s) => parseFloat(String(s).trim()));
      const lat = parts.length >= 2 && !isNaN(parts[0]) ? parts[0] : 52.37;
      const lng = parts.length >= 2 && !isNaN(parts[1]) ? parts[1] : 4.89;
      const zAttr = parseInt(this.container.getAttribute('data-map-overview-zoom') || '10', 10);
      const z = !isNaN(zAttr) ? zAttr : 10;
      this.map.setCenter([lng, lat]);
      this.map.setZoom(z);
    }

    /**
     * After grid filters: fit map to search point + visible (in-radius) vendor cards only.
     */
    fitMapToSearchAreaFromDom(panelName, userLat, userLng) {
      if (!this.map) return;
      if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) return;
      this.showAllVendorMarkers();
      this.addUserLocationPin(userLat, userLng);
      const panel = this.container.querySelector(`[data-discovery-panel="${panelName}"]`);
      const grid = panel?.querySelector('[data-discovery-grid]');
      const pts = [[userLat, userLng]];
      if (grid) {
        grid.querySelectorAll('li[data-discovery-vendor-handle]:not(.discovery__filter-hidden)').forEach((li) => {
          const plat = parseFloat(li.getAttribute('data-discovery-lat') || '');
          const plng = parseFloat(li.getAttribute('data-discovery-lng') || '');
          if (Number.isFinite(plat) && Number.isFinite(plng)) pts.push([plat, plng]);
        });
      }
      if (pts.length >= 2) {
        this._fitLatLngBounds(pts, MAP_SEARCH_FIT_MAX_ZOOM);
      } else {
        this.map.setCenter([userLng, userLat]);
        this.map.setZoom(12);
      }
    }

    /** Fit bounds to all vendor pins plus optional user point (never hides pins). */
    _fitUserAndAllVendors(userLat, userLng) {
      if (!this.map) return;
      this.showAllVendorMarkers();
      const pts = this.markers.map((e) => [e.lngLat[1], e.lngLat[0]]);
      if (typeof userLat === 'number' && typeof userLng === 'number' && Number.isFinite(userLat) && Number.isFinite(userLng)) {
        pts.push([userLat, userLng]);
      }
      if (pts.length >= 2) {
        this._fitLatLngBounds(pts, MAP_AUTO_FIT_MAX_ZOOM);
      } else if (pts.length === 1) {
        this.map.setCenter([pts[0][1], pts[0][0]]);
        const zAttr = parseInt(this.container.getAttribute('data-map-zoom') || '', 10);
        this.map.setZoom(!isNaN(zAttr) ? zAttr : this.defaultZoom);
      }
    }

    setCenterFromLocation(locationStr) {
      if (!this.map) return Promise.resolve(false);
      const panel = this.panel;
      return geocode(locationStr).then((coord) => {
        if (!coord) return false;
        this.addUserLocationPin(coord.lat, coord.lng);
        requestAnimationFrame(() => this.fitMapToSearchAreaFromDom(panel, coord.lat, coord.lng));
        return true;
      });
    }

    addUserLocationPin(lat, lng) {
      if (!this.map || typeof window.mapboxgl === 'undefined') return;
      if (this.userMarker) this.userMarker.remove();
      const shared = window.SousMapboxShared;
      if (shared && typeof shared.addMarker === 'function') {
        this.userMarker = shared.addMarker(this.map, {
          lat,
          lng,
          kind: 'user',
          anchor: 'center',
          classNames: 'discovery-map__marker discovery-map__marker--user'
        });
        return;
      }
      const el = createMarkerElement('user');
      this.userMarker = new window.mapboxgl.Marker({ element: el, anchor: 'center' }).setLngLat([lng, lat]).addTo(this.map);
    }

    setCenterFromCoords(lat, lng) {
      if (!this.map) return;
      const panel = this.panel;
      this.addUserLocationPin(lat, lng);
      requestAnimationFrame(() => this.fitMapToSearchAreaFromDom(panel, lat, lng));
    }

    fitToMarkers() {
      if (!this.map) return;
      this.applyAmsterdamDefaultView();
    }

    invalidateSize() {
      if (this.map) this.map.resize();
    }

    _addVendorMarker(m, coord, bounds) {
      if (!this.map || typeof window.mapboxgl === 'undefined') return null;
      const handle = m.handle || '';
      const markerEl = createMarkerElement('vendor');
      const popup = new window.mapboxgl.Popup({
        offset: 28,
        closeButton: false,
        closeOnMove: true,
        maxWidth: '320px'
      }).setHTML(buildPopupHtml(m));
      const shared = window.SousMapboxShared;
      let marker = null;
      if (shared && typeof shared.addMarker === 'function') {
        marker = shared.addMarker(this.map, {
          element: markerEl,
          lat: coord[0],
          lng: coord[1],
          anchor: 'bottom'
        });
      }
      if (!marker) {
        marker = new window.mapboxgl.Marker({ element: markerEl, anchor: 'bottom' })
          .setLngLat([coord[1], coord[0]])
          .addTo(this.map);
      }
      marker.setPopup(popup);
      const entry = { marker, popup, handle, lngLat: [coord[1], coord[0]], visible: true };
      this.markers.push(entry);
      if (Array.isArray(bounds)) bounds.push([coord[0], coord[1]]);
      return entry;
    }

    _setMarkerVisible(entry, visible) {
      if (!entry || !entry.marker) return;
      entry.visible = !!visible;
      const el = entry.marker.getElement();
      if (el) el.style.display = visible ? '' : 'none';
      if (!visible && entry.popup && entry.popup.isOpen()) entry.popup.remove();
    }

    _fitLatLngBounds(latLngs, maxZoom = MAP_AUTO_FIT_MAX_ZOOM) {
      if (!this.map || typeof window.mapboxgl === 'undefined' || !latLngs || !latLngs.length) return;
      const bounds = new window.mapboxgl.LngLatBounds();
      latLngs.forEach(([lat, lng]) => {
        if (typeof lat === 'number' && typeof lng === 'number') bounds.extend([lng, lat]);
      });
      this.map.fitBounds(bounds, { padding: 30, maxZoom, duration: 350 });
    }
  }

  DiscoveryMap.reverseGeocode = reverseGeocode;
  window.DiscoveryMap = DiscoveryMap;
  window.DiscoveryMapGeocode = geocode;
})();

/**
 * DiscoveryMapUi — map FAB, overlay, slider and geolocation wiring
 *
 * Extracted from discovery.js so the main controller can delegate
 * map-specific behaviour to this module.
 *
 * Exposed as window.DiscoveryMapUi.
 */
(function () {
  'use strict';

  const $ = (el, sel) => (el ? el.querySelector(sel) : null);
  const $$ = (el, sel) => (el ? Array.from(el.querySelectorAll(sel)) : []);

  const setVisible = (el, visible) => {
    if (!el) return;
    el.hidden = !visible;
    el.setAttribute('aria-hidden', !visible);
  };

  function isMobileFilters() {
    return window.innerWidth <= 989;
  }

  function updateMapFab(instance) {
    const fab = $(instance.container, '[data-discovery-map-fab]');
    if (!fab) return;
    fab.hidden = !(
      isMobileFilters() &&
      (instance.currentView === 'pickup' || instance.currentView === 'dinein')
    );
  }

  function bindMapFab(instance) {
    $$(instance.container, '[data-discovery-map-overlay]').forEach((ov) => {
      const closeBtn = $(ov, '[data-discovery-map-overlay-close]');
      if (closeBtn) {
        closeBtn.addEventListener('click', () => closeMapOverlay(instance));
      }
    });

    const fab = $(instance.container, '[data-discovery-map-fab]');
    if (fab) {
      fab.addEventListener('click', () => openMapOverlay(instance));
    }
  }

  function initMapForPanel(instance, panel, forceInit = false) {
    if (panel !== 'pickup' && panel !== 'dinein') return;
    if (typeof window.DiscoveryMap !== 'function') return;
    if (!forceInit && isMobileFilters()) return;

    const el = $(instance.container, `[data-discovery-map][data-discovery-map-panel="${panel}"]`);
    if (!el) return;

    if (el.discoveryMapInstance) {
      setTimeout(() => el.discoveryMapInstance.invalidateSize(), 300);
      if (!isMobileFilters()) centerMapFromLocation(instance, panel);
      return;
    }

    const map = new window.DiscoveryMap(el, {
      container: instance.container,
      onReady: () => {
        if (!isMobileFilters()) centerMapFromLocation(instance, panel);
      },
      panel,
    });

    el.discoveryMapInstance = map;
    map.init();
    instance.maps[panel] = map;
  }

  function openMapOverlay(instance) {
    const panel = instance.currentView;
    if (panel !== 'pickup' && panel !== 'dinein') return;

    if (typeof instance.closeCategoryDropdown === 'function') instance.closeCategoryDropdown();

    const wrap     = $(instance.container, `[data-discovery-map-wrap][data-discovery-map-panel="${panel}"]`);
    const overlay  = $(instance.container, `[data-discovery-map-overlay][data-discovery-map-panel="${panel}"]`);
    const viewport = overlay?.querySelector('[data-discovery-map-overlay-viewport]');
    const mapEl    = $(instance.container, `[data-discovery-map][data-discovery-map-panel="${panel}"]`);
    if (!wrap || !overlay || !viewport || !mapEl) return;

    viewport.appendChild(mapEl);
    setVisible(overlay, true);

    instance.mapOverlayOpen = true;
    instance.mapOverlayPanel = panel;
    document.body.style.overflow = 'hidden';

    if (!mapEl.discoveryMapInstance) {
      initMapForPanel(instance, panel, true);
    }

    requestAnimationFrame(() => {
      const map = mapEl.discoveryMapInstance;
      if (map) {
        map.invalidateSize();
        map.showAllVendorMarkers?.();
        const c = instance.getLocationCoords(panel);
        if (c && typeof c.lat === 'number' && typeof c.lng === 'number') {
          map.setCenterFromCoords(c.lat, c.lng);
        } else {
          const loc = (instance.locationInput?.value || '').trim();
          if (loc) centerMapFromLocation(instance, panel);
          else map.applyAmsterdamDefaultView?.();
        }
      }
      refreshMapSliderFromGrid(instance, panel);
    });
  }

  function closeMapOverlay(instance) {
    const panel =
      instance.mapOverlayPanel || instance.currentView;
    const overlay = $(instance.container, `[data-discovery-map-overlay][data-discovery-map-panel="${panel}"]`);
    const wrap    = $(instance.container, `[data-discovery-map-wrap][data-discovery-map-panel="${panel}"]`);
    const mapEl   = $(instance.container, `[data-discovery-map][data-discovery-map-panel="${panel}"]`);

    // Move map back to its original wrapper so it stays in the DOM
    if (overlay && wrap && mapEl) {
      wrap.appendChild(mapEl);
      setVisible(overlay, false);
    }

    instance.mapOverlayOpen = false;
    instance.mapOverlayPanel = null;
    document.body.style.overflow = '';

    if (panel === 'pickup' || panel === 'dinein') {
      mapEl?.discoveryMapInstance?.showAllVendorMarkers?.();
    }
  }

  function refreshMapSliderFromGrid(instance, panel) {
    const overlay = $(instance.container, `[data-discovery-map-overlay][data-discovery-map-panel="${panel}"]`);
    const track   = overlay?.querySelector('[data-discovery-map-slider]');
    const grid    = $(
      $(instance.container, `[data-discovery-panel="${panel}"]`),
      '[data-discovery-grid]'
    );
    if (!track || !grid) return;

    track.innerHTML = '';

    const visible = $$(grid, 'li[data-discovery-vendor-handle]').filter(
      (li) => !li.classList.contains('discovery__filter-hidden')
    );

    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'discovery__map-slider-empty';
      empty.textContent =
        instance.container.getAttribute('data-map-slider-empty') ||
        'Pan the map to see vendors';
      track.appendChild(empty);
      return;
    }

    visible.forEach((li) => {
      const wrapper = li.querySelector(
        '.discovery-vendor-card__wrapper, .card-wrapper'
      );
      const slide = Object.assign(document.createElement('div'), {
        className: 'discovery__map-slider-item',
      });

      if (wrapper) {
        const clone = wrapper.cloneNode(true);
        /* Vendor cards already contain links (image, title, CTA). Wrapping in a second <a> is invalid HTML and breaks inner clicks. */
        if (wrapper.classList.contains('discovery-vendor-card__wrapper')) {
          slide.appendChild(clone);
        } else {
          const href =
            li.querySelector('a[href]')?.getAttribute('href') || '#';
          const a = Object.assign(document.createElement('a'), { href });
          a.appendChild(clone);
          slide.appendChild(a);
        }
      } else {
        const inner = li.firstElementChild;
        if (!inner) return;
        const href =
          inner.querySelector('a[href]')?.getAttribute('href') || '#';
        const a = Object.assign(document.createElement('a'), { href });
        a.appendChild(inner.cloneNode(true));
        slide.appendChild(a);
      }

      track.appendChild(slide);
    });
  }

  function centerMapFromLocation(instance, panel) {
    const map = instance.container
      .querySelector(`[data-discovery-map][data-discovery-map-panel="${panel}"]`)
      ?.discoveryMapInstance;
    const locVal = (instance.locationInput?.value || '').trim();
    if (!map || !locVal) return Promise.resolve(false);
    return map.setCenterFromLocation(locVal);
  }

  function syncMapAfterGrid(instance, panelName) {
    if (panelName !== 'pickup' && panelName !== 'dinein') return;
    const map = instance.container.querySelector(
      `[data-discovery-map][data-discovery-map-panel="${panelName}"]`
    )?.discoveryMapInstance;
    if (!map || typeof map.fitMapToSearchAreaFromDom !== 'function') return;
    const loc = (instance.locationInput?.value || '').trim();
    const c = instance.getLocationCoords(panelName);
    if (loc && c && typeof c.lat === 'number' && typeof c.lng === 'number') {
      requestAnimationFrame(() => map.fitMapToSearchAreaFromDom(panelName, c.lat, c.lng));
    } else if (!loc) {
      map.applyAmsterdamDefaultView();
    }
  }

  function handleGeolocate(instance) {
    if (
      !navigator.geolocation ||
      (instance.currentType !== 'pickup' && instance.currentType !== 'dinein')
    ) {
      return;
    }

    const btn = $(instance.container, '[data-discovery-geolocate]');
    const done = () => {
      if (btn) {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
      }
    };

    if (btn) {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords: { latitude, longitude } }) => {
        const panel = instance.currentView;
        if ((panel === 'pickup' || panel === 'dinein') && instance.setLocationCoords) {
          instance.setLocationCoords('pickup', { lat: latitude, lng: longitude });
          instance.setLocationCoords('dinein', { lat: latitude, lng: longitude });
          instance.applyDateLocationFilter?.();
        }

        (window.DiscoveryMap?.reverseGeocode || (() => Promise.resolve(null)))(
          latitude,
          longitude
        )
          .then((label) => {
            if (instance.locationInput && label) {
              instance.locationInput.value = label;
              instance.pushUrl();
            }
          })
          .finally(done);
      },
      done
    );
  }

  window.DiscoveryMapUi = {
    isMobileFilters,
    updateMapFab,
    bindMapFab,
    initMapForPanel,
    openMapOverlay,
    closeMapOverlay,
    refreshMapSliderFromGrid,
    centerMapFromLocation,
    syncMapAfterGrid,
    handleGeolocate,
  };
})();

