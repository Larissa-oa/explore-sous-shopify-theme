(function () {
  function initTabs(container) {
    if (!container) return;
    var tabs = container.querySelectorAll('.product-info-tabs__tab');
    var panels = container.querySelectorAll('.product-info-tabs__panel');
    if (tabs.length === 0 || panels.length === 0) return;

    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) {
          t.classList.remove('product-info-tabs__tab--active');
          t.setAttribute('aria-selected', 'false');
        });
        panels.forEach(function (p) {
          p.classList.remove('product-info-tabs__panel--active');
          p.hidden = true;
        });
        tab.classList.add('product-info-tabs__tab--active');
        tab.setAttribute('aria-selected', 'true');
        if (panels[i]) {
          panels[i].classList.add('product-info-tabs__panel--active');
          panels[i].hidden = false;
        }
      });
    });
  }

  function init() {
    document.querySelectorAll('.product-info-tabs').forEach(initTabs);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
  document.addEventListener('shopify:section:load', init);
})();
