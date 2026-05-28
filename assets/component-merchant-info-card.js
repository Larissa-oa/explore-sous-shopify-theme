(function () {
  const CARD_SELECTOR = '[data-merchant-info-card]';

  const copyText = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const input = document.createElement('input');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(input);

    if (!copied) {
      throw new Error('Copy failed');
    }
  };

  const initDescriptionToggle = (card) => {
    const description = card.querySelector('[data-merchant-description]');
    const toggle = card.querySelector('[data-merchant-toggle]');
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

  const initShare = (card) => {
    const shareButton = card.querySelector('[data-merchant-share]');
    if (!shareButton) return;

    shareButton.addEventListener('click', async () => {
      const shareLabel = shareButton.getAttribute('data-share-label') || 'Share';
      const shareSuccessLabel = shareButton.getAttribute('data-share-success-label') || 'Link copied';
      const shareUrl = window.location.href;

      try {
        await copyText(shareUrl);
        shareButton.setAttribute('aria-label', 'Copied link');
        window.setTimeout(() => shareButton.setAttribute('aria-label', shareLabel), 1200);

        const toolbar = shareButton.closest('.merchant-info-card__toolbar');
        if (!toolbar) return;

        const existingFeedback = toolbar.querySelector('[data-merchant-share-feedback]');
        if (existingFeedback) existingFeedback.remove();
        if (shareButton._feedbackTimer) window.clearTimeout(shareButton._feedbackTimer);

        const shareFeedback = document.createElement('span');
        shareFeedback.className = 'merchant-info-card__share-feedback';
        shareFeedback.setAttribute('data-merchant-share-feedback', '');
        shareFeedback.setAttribute('aria-live', 'polite');
        shareFeedback.textContent = shareSuccessLabel;
        toolbar.appendChild(shareFeedback);

        shareButton._feedbackTimer = window.setTimeout(() => {
          shareFeedback.remove();
        }, 1400);
      } catch (error) {}
    });
  };

  const initCard = (card) => {
    if (!card || card.dataset.merchantInfoCardReady === 'true') return;
    card.dataset.merchantInfoCardReady = 'true';
    initDescriptionToggle(card);
    initShare(card);
  };

  const initAll = (root = document) => {
    const cards = root.querySelectorAll(CARD_SELECTOR);
    cards.forEach(initCard);
  };

  document.addEventListener('DOMContentLoaded', () => initAll(document));
  document.addEventListener('shopify:section:load', (event) => initAll(event.target || document));
})();
