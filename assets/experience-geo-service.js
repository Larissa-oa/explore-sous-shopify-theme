(function () {
  'use strict';

  if (window.ExpGeoService) return;

  const MARGIN = 0.25;
  const ROAD_FACTOR_LONG = 1.15;
  const ROAD_FACTOR_SHORT = 1.35;
  const ROAD_THRESHOLD_KM = 50;
  const MAX_TRAVEL_KM = 150;
  const API_TIMEOUT = 4000;

  const REGION = {
    1: { lat: 52.3676, lon: 4.9041 },
    2: { lat: 52.0705, lon: 4.3007 },
    3: { lat: 51.9225, lon: 4.4792 },
    4: { lat: 51.5719, lon: 5.0672 },
    5: { lat: 51.6978, lon: 5.3037 },
    6: { lat: 50.8513, lon: 5.6909 },
    7: { lat: 52.0907, lon: 6.2884 },
    8: { lat: 52.5168, lon: 6.0830 },
    9: { lat: 53.2012, lon: 5.7999 }
  };

  const cache = new Map();

  const clean = (pc) => {
    if (!pc) return null;
    const s = String(pc).replace(/\s/g, '').toUpperCase();
    return /^\d{4}[A-Z]{2}$/.test(s) ? s : null;
  };

  const geocode = async (pc) => {
    const key = clean(pc);
    if (!key) return null;
    if (cache.has(key)) return cache.get(key);

    let coords = REGION[key.charAt(0)] || REGION[1];
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT);
      const res = await fetch(
        'https://nominatim.openstreetmap.org/search?format=json&countrycodes=nl&limit=1&q=' +
          encodeURIComponent(key + ', Netherlands'),
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        if (data && data.length) coords = { lat: +data[0].lat, lon: +data[0].lon };
      }
    } catch (e) { /* fallback to regional centroid */ }

    cache.set(key, coords);
    return coords;
  };

  const haversine = (a, b) => {
    const R = 6371;
    const rad = (d) => d * Math.PI / 180;
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lon - a.lon);
    const x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  };

  const calculate = async (chefPC, custPC, ratePerKm) => {
    const empty = { distance: 0, cost: 0, available: false };
    if (!chefPC || !custPC || !ratePerKm) return empty;

    const from = await geocode(chefPC);
    const to = await geocode(custPC);
    if (!from || !to) return empty;

    const straight = haversine(from, to);
    const factor = straight > ROAD_THRESHOLD_KM ? ROAD_FACTOR_LONG : ROAD_FACTOR_SHORT;
    const km = straight * factor;

    if (km > MAX_TRAVEL_KM) return { distance: Math.round(km), cost: 0, available: false };

    const base = km * ratePerKm;
    const cost = Math.round((base + base * MARGIN) * 100) / 100;
    return { distance: Math.round(km), cost: cost, available: true };
  };

  window.ExpGeoService = {
    calculate: calculate,
    isValidPostalCode: (pc) => clean(pc) !== null
  };
})();
