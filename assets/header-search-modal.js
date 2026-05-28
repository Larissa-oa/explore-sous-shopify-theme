(function () {
  function init() {
    const details = document.querySelector('.header__search details');
    const modal = document.querySelector('.search-modal--portaled');
    if (!details || !modal) return;

    // Keep search modal in its native header flow so mobile matches desktop behavior.
    details.appendChild(modal);
    modal.classList.remove('search-modal--portaled', 'search-modal--open');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
