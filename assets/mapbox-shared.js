(() => {
  'use strict';

  if (window.SousMapboxShared) return;

  const MAPBOX_SCRIPT_URL = 'https://api.mapbox.com/mapbox-gl-js/v3.7.0/mapbox-gl.js';
  const MAPBOX_CSS_URL = 'https://api.mapbox.com/mapbox-gl-js/v3.7.0/mapbox-gl.css';
  const MAPBOX_DEFAULT_STYLE = 'mapbox://styles/mapbox/standard';
  const CSS_ID = 'sous-mapbox-css';
  const JS_ID = 'sous-mapbox-js';
  const VENDOR_MARKER_SVG = '<svg viewBox="0 0 26 34" aria-hidden="true" focusable="false"><path d="M13 1.5C6.6 1.5 1.5 6.6 1.5 13c0 8 9.8 18.6 11 20.1.3.3.8.3 1.1 0 1.2-1.5 11-12.1 11-20.1C24.5 6.6 19.4 1.5 13 1.5z" fill="#2563eb" stroke="#ffffff" stroke-width="1.6"/><circle cx="13" cy="13" r="4.1" fill="#ffffff"/></svg>';
  const USER_MARKER_SVG = '<svg viewBox="0 0 22 22" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7.2" fill="#2563eb" stroke="#ffffff" stroke-width="2"/><circle cx="11" cy="11" r="2.6" fill="#dbeafe"/></svg>';

  let mapboxLoadPromise = null;

  function ensureMapboxAssets() {
    if (typeof window !== 'undefined' && window.mapboxgl) return Promise.resolve(window.mapboxgl);
    if (mapboxLoadPromise) return mapboxLoadPromise;

    mapboxLoadPromise = new Promise((resolve, reject) => {
      if (!document.getElementById(CSS_ID)) {
        const link = document.createElement('link');
        link.id = CSS_ID;
        link.rel = 'stylesheet';
        link.href = MAPBOX_CSS_URL;
        document.head.appendChild(link);
      }

      const existing = document.getElementById(JS_ID);
      if (existing) {
        existing.addEventListener('load', () => resolve(window.mapboxgl), { once: true });
        existing.addEventListener('error', () => reject(new Error('Mapbox script failed to load')), { once: true });
        return;
      }

      const script = document.createElement('script');
      script.id = JS_ID;
      script.src = MAPBOX_SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve(window.mapboxgl);
      script.onerror = () => reject(new Error('Mapbox script failed to load'));
      document.head.appendChild(script);
    });

    return mapboxLoadPromise;
  }

  function createMarkerElement(kind = 'vendor', classNames = '') {
    const el = document.createElement('span');
    const markerKind = kind === 'user' ? 'user' : 'vendor';
    const extra = classNames ? ` ${classNames}` : '';
    el.className = `mapbox-shared-marker mapbox-shared-marker--${markerKind}${extra}`;
    el.innerHTML = markerKind === 'user' ? USER_MARKER_SVG : VENDOR_MARKER_SVG;
    return el;
  }

  function parseLatLng(value) {
    if (!value) return null;
    if (typeof value === 'string') {
      const parts = value.split(',').map((part) => Number(String(part).trim()));
      if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
        return { lat: parts[0], lng: parts[1] };
      }
      return null;
    }
    if (typeof value === 'object') {
      const lat = Number(value.latitude ?? value.lat);
      const lng = Number(value.longitude ?? value.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
    }
    return null;
  }

  function createMap(config) {
    if (typeof window.mapboxgl === 'undefined') return null;
    const centerLat = Number(config?.center?.lat);
    const centerLng = Number(config?.center?.lng);
    if (!Number.isFinite(centerLat) || !Number.isFinite(centerLng)) return null;
    const token = String(config?.token || '').trim();
    const style = String(config?.style || MAPBOX_DEFAULT_STYLE).trim() || MAPBOX_DEFAULT_STYLE;
    const zoom = Number.isFinite(Number(config?.zoom)) ? Number(config.zoom) : 12;

    window.mapboxgl.accessToken = token;
    const map = new window.mapboxgl.Map({
      container: config.container,
      style,
      center: [centerLng, centerLat],
      zoom,
      scrollZoom: !!config.scrollZoom,
      attributionControl: !!config.attributionControl,
      cooperativeGestures: !!config.cooperativeGestures
    });

    if (config.navigationControlPosition) {
      map.addControl(
        new window.mapboxgl.NavigationControl({ showCompass: !!config.showCompass }),
        config.navigationControlPosition
      );
    }

    if (config.compactAttribution) {
      map.addControl(new window.mapboxgl.AttributionControl({ compact: true }), 'bottom-right');
    }

    return map;
  }

  function addMarker(map, markerConfig) {
    if (!map || typeof window.mapboxgl === 'undefined' || !markerConfig) return null;
    const markerLat = Number(markerConfig.lat);
    const markerLng = Number(markerConfig.lng);
    if (!Number.isFinite(markerLat) || !Number.isFinite(markerLng)) return null;
    const element = markerConfig.element || createMarkerElement(markerConfig.kind, markerConfig.classNames || '');
    return new window.mapboxgl.Marker({ element, anchor: markerConfig.anchor || 'center' })
      .setLngLat([markerLng, markerLat])
      .addTo(map);
  }

  window.SousMapboxShared = {
    ensureMapboxAssets,
    createMarkerElement,
    parseLatLng,
    createMap,
    addMarker,
    MAPBOX_DEFAULT_STYLE
  };
})();
