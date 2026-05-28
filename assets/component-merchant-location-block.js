(() => {
  const ZOOM_LEVEL = 17;
  const shared = window.SousMapboxShared || {};
  const parseLatLng = typeof shared.parseLatLng === 'function' ? shared.parseLatLng : null;

  function readConfig(node) {
    const wrap = node.closest('.merchant-location__map');
    const el = wrap && wrap.querySelector('script[data-merchant-location-config]');
    try {
      return JSON.parse((el && el.textContent.trim()) || '{}');
    } catch (_e) {
      return {};
    }
  }

  function initOne(node) {
    if (node.dataset.merchantMapInit === 'true' || typeof shared.createMap !== 'function') return;
    const coords = parseLatLng ? parseLatLng(readConfig(node)) : null;
    if (!coords) return;

    node.dataset.merchantMapInit = 'true';
    const map = shared.createMap({
      container: node,
      token: node.getAttribute('data-mapbox-token'),
      style: node.getAttribute('data-mapbox-style') || shared.MAPBOX_DEFAULT_STYLE,
      center: coords,
      zoom: ZOOM_LEVEL,
      scrollZoom: false,
      attributionControl: false,
      showCompass: false,
      navigationControlPosition: 'top-right'
    });
    if (!map) return;

    shared.addMarker(map, {
      lat: coords.lat,
      lng: coords.lng,
      kind: 'vendor',
      classNames: 'merchant-location__pin merchant-location__pin--vendor',
      anchor: 'center'
    });

    // Add a matching "you are here" pin when browser location is allowed.
    if (navigator.geolocation && typeof shared.addMarker === 'function') {
      navigator.geolocation.getCurrentPosition(({ coords: c }) => {
        shared.addMarker(map, {
          lat: c.latitude,
          lng: c.longitude,
          kind: 'user',
          classNames: 'merchant-location__pin merchant-location__pin--user',
          anchor: 'center'
        });
      }, () => {});
    }

    requestAnimationFrame(() => map.resize());
  }

  function initAll() {
    document.querySelectorAll('.merchant-location__mapbox-map').forEach(initOne);
  }

  function bindDirectionsLinks() {
    const isiOS = /iPad|iPhone|iPod/.test(window.navigator.userAgent);
    const isAndroid = /Android/i.test(window.navigator.userAgent);

    document.querySelectorAll('[data-merchant-directions-link]').forEach((link) => {
      if (link.dataset.directionsBound === 'true') return;
      link.dataset.directionsBound = 'true';

      link.addEventListener('click', (event) => {
        const lat = (link.dataset.lat || '').trim();
        const lng = (link.dataset.lng || '').trim();
        if (!lat || !lng) return;

        const destination = `${lat},${lng}`;
        const googleUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;

        if (isiOS) {
          event.preventDefault();
          window.location.href = `https://maps.apple.com/?daddr=${encodeURIComponent(destination)}`;
          return;
        }

        if (isAndroid) {
          event.preventDefault();
          window.location.href = `geo:${destination}?q=${encodeURIComponent(destination)}`;
          setTimeout(() => window.open(googleUrl, '_blank', 'noopener,noreferrer'), 350);
        }
      });
    });
  }

  function ensureMapboxAndInit() {
    if (!shared || typeof shared.ensureMapboxAssets !== 'function') return;
    shared.ensureMapboxAssets().then(() => initAll()).catch(() => {});
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      ensureMapboxAndInit();
      bindDirectionsLinks();
    });
  } else {
    ensureMapboxAndInit();
    bindDirectionsLinks();
  }
})();
