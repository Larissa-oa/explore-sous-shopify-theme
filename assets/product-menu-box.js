(function () {
  function init() {
    document.querySelectorAll('[data-menu-more]').forEach(function (btn) {
      if (btn.dataset.done) return;
      var desc = document.getElementById(btn.getAttribute('aria-controls'));
      if (!desc) return;
      var h = desc.scrollHeight;
      var lineH = parseInt(getComputedStyle(desc).lineHeight, 10) || 22;
      if (h <= lineH * 3) {
        btn.style.display = 'none';
        btn.dataset.done = '1';
        return;
      }
      btn.addEventListener('click', function () {
        var open = desc.classList.contains('menu-box__desc--expanded');
        desc.classList.toggle('menu-box__desc--truncated', open);
        desc.classList.toggle('menu-box__desc--expanded', !open);
        btn.textContent = open ? btn.dataset.more : btn.dataset.less;
      });
      btn.dataset.done = '1';
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  document.addEventListener('shopify:section:load', init);
})();
