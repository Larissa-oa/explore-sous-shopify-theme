(function () {
  const CARD_SELECTOR = '[data-experience-card]';

  const initCard = (card) => {
    if (!card || card.dataset.experienceCardReady === 'true') return;
    card.dataset.experienceCardReady = 'true';

    const description = card.querySelector('[data-experience-card-description]');
    const toggle = card.querySelector('[data-experience-card-toggle]');
    if (!description || !toggle) return;

    if (description.scrollHeight > description.clientHeight + 1) {
      toggle.hidden = false;
    }

    toggle.addEventListener('click', () => {
      const expanded = description.classList.toggle('is-expanded');
      toggle.setAttribute('aria-expanded', String(expanded));

      const seeMore = toggle.querySelector('[data-see-more]');
      const seeLess = toggle.querySelector('[data-see-less]');
      if (seeMore) seeMore.hidden = expanded;
      if (seeLess) seeLess.hidden = !expanded;
    });
  };

  const initAll = (root = document) => {
    const cards = root.querySelectorAll(CARD_SELECTOR);
    cards.forEach(initCard);
  };

  document.addEventListener('DOMContentLoaded', () => initAll(document));
  document.addEventListener('shopify:section:load', (event) => initAll(event.target || document));
})();
