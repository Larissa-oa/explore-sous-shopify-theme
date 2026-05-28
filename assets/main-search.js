class MainSearch extends SearchForm {
  constructor() {
    super();
    this.allSearchInputs = document.querySelectorAll('input[type="search"]');
    this.setupEventListeners();
    this.loadCollectionMatches();
    this.onResize = this.onResize.bind(this);
    window.addEventListener('resize', this.onResize);
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this.onResize);
  }

  setupEventListeners() {
    let allSearchForms = [];
    this.allSearchInputs.forEach((input) => allSearchForms.push(input.form));
    this.input.addEventListener('focus', this.onInputFocus.bind(this));
    if (allSearchForms.length < 2) return;
    allSearchForms.forEach((form) => form.addEventListener('reset', this.onFormReset.bind(this)));
    this.allSearchInputs.forEach((input) => input.addEventListener('input', this.onInput.bind(this)));
  }

  onFormReset(event) {
    super.onFormReset(event);
    if (super.shouldResetForm()) {
      this.keepInSync('', this.input);
    }
  }

  onInput(event) {
    const target = event.target;
    this.keepInSync(target.value, target);
  }

  onInputFocus() {
    const isSmallScreen = window.innerWidth < 750;
    if (isSmallScreen) {
      this.scrollIntoView({ behavior: 'smooth' });
    }
  }

  keepInSync(value, target) {
    this.allSearchInputs.forEach((input) => {
      if (input !== target) {
        input.value = value;
      }
    });
  }

  loadCollectionMatches() {
    const container = document.querySelector('[data-main-search-collections]');
    if (!container) return;

    const list = container.querySelector('[data-main-search-collections-list]');
    if (!list) return;

    if (list.children.length > 0) {
      this.refreshCollectionSliderUI(container, list);
      container.classList.remove('hidden');
      return;
    }

    const searchTerm = (container.dataset.term || '').trim();
    if (!searchTerm.length) return;

    fetch(
      `${routes.predictive_search_url}?q=${encodeURIComponent(searchTerm)}&resources[type]=collection&resources[limit]=6&section_id=predictive-search`
    )
      .then((response) => {
        if (!response.ok) throw new Error(response.status);
        return response.text();
      })
      .then((markup) => {
        const parsed = new DOMParser().parseFromString(markup, 'text/html');
        const collectionLinks = parsed.querySelectorAll('li[id^="predictive-search-option-collection-"] a');
        if (!collectionLinks.length) return;

        const seen = new Set();
        const sliderEnabled = container.dataset.sliderEnabled === 'true';
        const sectionId = container.dataset.sectionId || 'main-search';
        let appendedCount = 0;
        collectionLinks.forEach((link) => {
          const href = link.getAttribute('href');
          const title = link.querySelector('.predictive-search__item-heading')?.textContent?.trim();
          const image = link.querySelector('img');
          if (!href || !title || seen.has(href)) return;
          seen.add(href);

          const item = document.createElement('li');
          item.className = `template-search__collections-item collection-list__item grid__item${sliderEnabled ? ' slider__slide' : ''}`;
          item.id = `Slide-${sectionId}-collections-js-${appendedCount + 1}`;

          const wrapper = document.createElement('div');
          wrapper.className = 'card-wrapper animate-arrow template-search__collection-card-wrapper product-card-wrapper';

          const card = document.createElement('div');
          card.className = 'card card--standard card--media';

          const cardInner = document.createElement('div');
          cardInner.className = 'card__inner ratio';
          cardInner.style.setProperty('--ratio-percent', '100%');

          const media = document.createElement('div');
          media.className = 'card__media';
          const mediaTransparent = document.createElement('div');
          mediaTransparent.className = 'media media--transparent media--hover-effect';
          if (image?.src) {
            const imageEl = document.createElement('img');
            imageEl.src = image.src;
            imageEl.alt = image.alt || title;
            imageEl.loading = 'lazy';
            imageEl.className = 'motion-reduce';
            mediaTransparent.append(imageEl);
          } else {
            item.classList.add('collection-list__item--no-media');
          }
          media.append(mediaTransparent);
          cardInner.append(media);

          const content = document.createElement('div');
          content.className = 'card__content';
          const info = document.createElement('div');
          info.className = 'card__information';

          const heading = document.createElement('h3');
          heading.className = 'card__heading';
          const anchor = document.createElement('a');
          anchor.className = 'full-unstyled-link';
          anchor.href = href;
          anchor.textContent = title;
          heading.append(anchor);

          info.append(heading);
          content.append(info);
          card.append(cardInner, content);
          wrapper.append(card);
          item.append(wrapper);
          list.append(item);
          appendedCount += 1;
        });

        if (list.children.length > 0) {
          const sliderComponent = container.querySelector('slider-component');
          if (sliderComponent && typeof sliderComponent.resetPages === 'function') {
            sliderComponent.resetPages();
          }
          this.refreshCollectionSliderUI(container, list);
          container.classList.remove('hidden');
        }
      })
      .catch(() => {});
  }

  onResize() {
    const container = document.querySelector('[data-main-search-collections]');
    const list = container?.querySelector('[data-main-search-collections-list]');
    if (!container || !list) return;
    this.syncCollectionSliderControls(container, list);
  }

  refreshCollectionSliderUI(container, list) {
    this.syncCollectionSliderControls(container, list);
    requestAnimationFrame(() => this.syncCollectionSliderControls(container, list));
  }

  syncCollectionSliderControls(container, list) {
    const sliderEnabled = container.dataset.sliderEnabled === 'true';
    const header = container.querySelector('[data-main-search-collections-header]');
    const controls = container.querySelector('.slider-buttons');
    if (!sliderEnabled || !header || !controls || !list) return;

    const sliderNeeded = list.scrollWidth > list.clientWidth + 2;
    controls.classList.toggle('hidden', !sliderNeeded);
    header.classList.toggle('collection__title--has-arrows', sliderNeeded);

    if (sliderNeeded) {
      header.setAttribute('data-slider-controls-target', '');
      if (typeof moveSliderButtonsToTargets === 'function') {
        moveSliderButtonsToTargets(container);
      }
    } else {
      header.removeAttribute('data-slider-controls-target');
    }
  }
}

customElements.define('main-search', MainSearch);
