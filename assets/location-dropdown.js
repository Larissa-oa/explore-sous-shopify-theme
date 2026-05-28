/**
 * Location dropdown
 * Shared behaviour for discovery header and hero search bar.
 *
 * - Opens when its target input receives focus/click
 * - "Current location" uses navigator.geolocation + reverse geocode
 * - Keeps a small list of recent locations in localStorage
 * - Optional city suggestions via data-location-cities
 */
(function () {
  'use strict';

  const reverseGeocode = (lat, lng) => {
    if (typeof fetch === 'undefined') return Promise.resolve(null);
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lng)}&format=json&zoom=14`;
    return fetch(url, { headers: { Accept: 'application/json' } })
      .then((r) => r.json())
      .then((data) => {
        const a = data && data.address;
        if (!a) return null;
        const pc = a.postcode || '';
        const city = a.city || a.town || a.village || a.municipality || a.state || '';
        const label = [pc, city].filter(Boolean).join(' ');
        return label || null;
      })
      .catch(() => null);
  };

  const setTargetValue = (dropdown, value) => {
    const target =
      dropdown._locationTargetInput ||
      (() => {
        const id = dropdown.getAttribute('data-location-target') || '';
        return id ? document.getElementById(id) : null;
      })();
    if (!target) return;
    target.value = value;
    try {
      target.dispatchEvent(new Event('input', { bubbles: true }));
      target.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (_err) {
      /* ignore */
    }
  };

  const renderSuggestions = (dropdown, term) => {
    const wrap = dropdown.querySelector('[data-location-suggestions-wrap]');
    const list = dropdown.querySelector('[data-location-suggestions]');
    if (!wrap || !list) return;
    const src = (dropdown.getAttribute('data-location-cities') || '').split(',');
    const q = (term || '').trim().toLowerCase();
    list.innerHTML = '';
    if (!src.length || !q) {
      wrap.hidden = true;
      return;
    }
    const seen = new Set();
    const matches = src
      .map((c) => String(c || '').trim())
      .filter(Boolean)
      .filter((c) => {
        const lower = c.toLowerCase();
        if (!lower.includes(q)) return false;
        if (seen.has(lower)) return false;
        seen.add(lower);
        return true;
      })
      .slice(0, 6);
    if (!matches.length) {
      wrap.hidden = true;
      return;
    }
    matches.forEach((label) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'location-dropdown__chip';
      btn.dataset.locationChoice = label;

      const icon = document.createElement('span');
      icon.className = 'location-dropdown__chip-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML =
        '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">' +
        '<path d="M12 2C8.686 2 6 4.686 6 8c0 4.418 6 10 6 10s6-5.582 6-10c0-3.314-2.686-6-6-6zm0 8.25A2.25 2.25 0 1 1 12 6a2.25 2.25 0 0 1 0 4.5z"></path>' +
        '</svg>';

      const text = document.createElement('span');
      text.textContent = label;

      btn.appendChild(icon);
      btn.appendChild(text);
      list.appendChild(btn);
    });
    wrap.hidden = false;
  };

  const disarmLocationScroll = (dd) => {
    if (dd._disarmLocationScroll) {
      dd._disarmLocationScroll();
      dd._disarmLocationScroll = null;
    }
  };

  const closeAll = (except) => {
    document.querySelectorAll('[data-location-dropdown]').forEach((dd) => {
      if (dd !== except) {
        disarmLocationScroll(dd);
        dd.classList.remove('is-open');
      }
    });
    if (window.SousDropdownBehavior?.syncMobileDrawerState) {
      window.SousDropdownBehavior.syncMobileDrawerState();
    }
  };

  const initDropdown = (dropdown) => {
    if (dropdown.dataset.locationInited) return;
    dropdown.dataset.locationInited = '1';

    const searchInput = dropdown.querySelector('[data-location-search-input]');
    const clearBtn = dropdown.querySelector('[data-location-clear]');
    const closeBtn = dropdown.querySelector('[data-location-close]');
    const overlayBtn = dropdown.querySelector('[data-location-overlay]');
    const currentBtn = dropdown.querySelector('[data-location-current]');

    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        disarmLocationScroll(dropdown);
        dropdown.classList.remove('is-open');
        if (window.SousDropdownBehavior?.syncMobileDrawerState) {
          window.SousDropdownBehavior.syncMobileDrawerState();
        }
      });
    }

    if (overlayBtn) {
      overlayBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        disarmLocationScroll(dropdown);
        dropdown.classList.remove('is-open');
        if (window.SousDropdownBehavior?.syncMobileDrawerState) {
          window.SousDropdownBehavior.syncMobileDrawerState();
        }
      });
    }

    if (searchInput) {
      searchInput.addEventListener('input', () => {
        renderSuggestions(dropdown, searchInput.value);
      });
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const val = searchInput.value.trim();
          if (!val) return;
          setTargetValue(dropdown, val);
          closeAll();
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        // Clear the bound target input value and notify listeners so other
        // components (discovery header, search bar) react correctly.
        setTargetValue(dropdown, '');

        // Reset the internal search input and hide suggestions so the customer
        // can easily start over.
        if (searchInput) {
          searchInput.value = '';
          renderSuggestions(dropdown, '');
          requestAnimationFrame(() => {
            if (window.SousDropdownBehavior && typeof window.SousDropdownBehavior.focusInputNoScroll === 'function') {
              window.SousDropdownBehavior.focusInputNoScroll(searchInput);
            } else {
              try {
                searchInput.focus({ preventScroll: true });
              } catch (_e) {
                searchInput.focus();
              }
            }
          });
        }
      });
    }

    if (currentBtn && typeof navigator !== 'undefined' && navigator.geolocation) {
      currentBtn.addEventListener('click', () => {
        currentBtn.disabled = true;
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            reverseGeocode(coords.latitude, coords.longitude)
              .then((label) => {
                const val =
                  label ||
                  `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`;
                setTargetValue(dropdown, val);
              })
              .finally(() => {
                currentBtn.disabled = false;
                closeAll();
              });
          },
          () => {
            currentBtn.disabled = false;
          }
        );
      });
    }

    dropdown.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-location-choice]');
      if (!btn) return;
      e.preventDefault();
      const label = btn.dataset.locationChoice || btn.textContent || '';
      setTargetValue(dropdown, label.trim());
      closeAll();
    });
  };

  const attachTriggers = () => {
    document.querySelectorAll('[data-location-dropdown]').forEach((dropdown) => {
      initDropdown(dropdown);

      // Find the wrap that contains this dropdown (before we move it). The dropdown
      // is rendered inside [data-discovery-location-wrap] or [data-search-bar-location-wrap].
      const wrap =
        dropdown.parentElement?.hasAttribute?.('data-discovery-location-wrap') ||
        dropdown.parentElement?.hasAttribute?.('data-search-bar-location-wrap')
          ? dropdown.parentElement
          : null;

      const input = wrap
        ? wrap.querySelector('[data-discovery-location-input], [data-search-bar-location-input]')
        : null;

      // Fallback: match by data-location-target id (in case DOM structure changes)
      const targetId = dropdown.getAttribute('data-location-target') || '';
      const target = input || (targetId ? document.getElementById(targetId) : null);
      if (!target) return;

      dropdown._locationTargetInput = target;

      if (dropdown.parentElement !== document.body) {
        document.body.appendChild(dropdown);
      }

      const positionDropdown = () => {
        const rect = target.getBoundingClientRect();
        const gap = 8;
        const margin = 12;
        const vw = window.innerWidth;
        const maxWidth = 380;

        const barEl =
          wrap?.closest?.('.search-bar__inner') ||
          wrap?.closest?.('.discovery__header-date-location');
        const barRect = barEl ? barEl.getBoundingClientRect() : null;

        if (vw < 750 && barRect && barRect.width > 0) {
          let left = barRect.left;
          let width = Math.min(barRect.width, vw - margin * 2);
          if (left + width > vw - margin) {
            width = Math.max(0, vw - margin - left);
          }
          if (left < margin) {
            width = Math.min(barRect.width, vw - margin * 2);
            left = margin;
          }
          const top = rect.bottom + gap;
          dropdown.style.top = `${top}px`;
          dropdown.style.left = `${left}px`;
          dropdown.style.width = `${width}px`;
          dropdown.style.minWidth = '';
          dropdown.style.maxWidth = '';
          return;
        }

        dropdown.style.width = '';
        let left = rect.left;
        const top = rect.bottom + gap;
        if (vw < 750) {
          left = Math.max(margin, Math.min(left, vw - maxWidth - margin));
        }
        dropdown.style.top = `${top}px`;
        dropdown.style.left = `${left}px`;
        if (rect.width > 0) {
          dropdown.style.minWidth = `${Math.max(rect.width, 240)}px`;
        } else {
          dropdown.style.minWidth = '';
        }
      };

      dropdown._sousReposition = positionDropdown;
      if (window.SousDropdownBehavior && typeof window.SousDropdownBehavior.ensureOpenOverlayRepositionHook === 'function') {
        window.SousDropdownBehavior.ensureOpenOverlayRepositionHook();
      }

      const open = () => {
        if (dropdown.classList.contains('is-open')) {
          positionDropdown();
          return;
        }
        disarmLocationScroll(dropdown);
        closeAll(dropdown);
        positionDropdown();
        dropdown.classList.add('is-open');
        if (window.SousDropdownBehavior?.syncMobileDrawerState) {
          window.SousDropdownBehavior.syncMobileDrawerState();
        }
        const B = window.SousDropdownBehavior;
        const isDesktop = window.matchMedia('(min-width: 990px)').matches;
        if (isDesktop && B && typeof B.armScrollToClose === 'function') {
          dropdown._disarmLocationScroll = B.armScrollToClose(
            () => dropdown.classList.contains('is-open'),
            () => {
              dropdown.classList.remove('is-open');
              dropdown._disarmLocationScroll = null;
              if (window.SousDropdownBehavior?.syncMobileDrawerState) {
                window.SousDropdownBehavior.syncMobileDrawerState();
              }
            }
          );
        }
        if (window.SousPopups) window.SousPopups.open('location');
        const panelSearch = dropdown.querySelector('[data-location-search-input]');
        if (panelSearch) {
          requestAnimationFrame(() => {
            if (window.SousDropdownBehavior && typeof window.SousDropdownBehavior.focusInputNoScroll === 'function') {
              window.SousDropdownBehavior.focusInputNoScroll(panelSearch);
            } else {
              try {
                panelSearch.focus({ preventScroll: true });
              } catch (_e) {
                panelSearch.focus();
              }
              try {
                panelSearch.select();
              } catch (_e2) {
                /* ignore */
              }
            }
          });
        }
      };

      target.addEventListener('focus', open);
      target.addEventListener(
        'pointerdown',
        () => {
          open();
        },
        true
      );
      target.addEventListener('click', open);

      // Open from anywhere in the location field area.
      if (wrap && wrap !== target) {
        wrap.addEventListener('click', (e) => {
          if (e.target.closest?.('[data-location-dropdown]')) return;
          if (e.target.closest?.('button')) return;
          open();
        });
      }
    });

    document.addEventListener('click', (e) => {
      if (window.matchMedia('(max-width: 989px)').matches) return;
      const dd = e.target.closest('[data-location-dropdown]');
      const isTarget =
        e.target.closest('[data-discovery-location-wrap]') ||
        e.target.closest('[data-search-bar-location-wrap]');
      if (!dd && !isTarget) closeAll();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAll();
    });
  };

  const init = () => {
    attachTriggers();
  };

  if (window.SousPopups) window.SousPopups.register('location', () => closeAll());

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  if (typeof Shopify !== 'undefined' && Shopify.designMode) {
    document.addEventListener('shopify:section:load', init);
  }
})();

