(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-exp-gallery-section]').forEach(initGallery);
  });

  function initGallery(sectionEl) {
    const sectionId = sectionEl.dataset.expGallerySection;
    const gallery = document.getElementById('Slider-Gallery-' + sectionId);
    const modal = document.getElementById('ExpGalleryModal-' + sectionId);

    if (gallery) initGrid(gallery, modal);
    if (modal) initLightbox(modal);
  }

  /* ── Grid: desktop swap + open lightbox ── */

  function initGrid(gallery, modal) {
    const mql = window.matchMedia('(min-width: 750px)');

    gallery.addEventListener('click', (e) => {
      const openBtn = e.target.closest('[data-action="open-modal"]');
      if (openBtn) {
        e.stopPropagation();
        if (modal) openLightbox(modal, parseInt(openBtn.dataset.slideIndex || '0', 10));
        return;
      }

      const item = e.target.closest('.exp-gallery__item');
      if (!item) return;

      const slideIndex = parseInt(item.dataset.slideIndex || '0', 10);

      if (mql.matches) {
        if (item.classList.contains('is-active')) {
          if (modal) openLightbox(modal, slideIndex);
        } else {
          const prev = gallery.querySelector('.is-active');
          if (prev) prev.classList.remove('is-active');
          item.classList.add('is-active');
        }
      } else {
        if (modal) openLightbox(modal, slideIndex);
      }
    });
  }

  /* ── Lightbox ── */

  function initLightbox(modal) {
    const slides = modal.querySelectorAll('.exp-gallery-modal__slide');
    const thumbs = modal.querySelectorAll('.exp-gallery-modal__thumb');
    const counter = modal.querySelector('[data-counter]');
    const prevBtn = modal.querySelector('[data-action="prev"]');
    const nextBtn = modal.querySelector('[data-action="next"]');
    const slidesContainer = modal.querySelector('.exp-gallery-modal__slides');
    const total = slides.length;

    if (total === 0) return;

    let current = 0;

    const goTo = (index) => {
      if (index < 0 || index >= total) return;
      slides[current].classList.remove('is-active');
      thumbs[current].classList.remove('is-active');
      current = index;
      slides[current].classList.add('is-active');
      thumbs[current].classList.add('is-active');
      thumbs[current].scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      if (counter) counter.textContent = (current + 1) + ' / ' + total;
      if (prevBtn) prevBtn.disabled = current === 0;
      if (nextBtn) nextBtn.disabled = current === total - 1;
    };

    const isOpen = () => modal.getAttribute('aria-hidden') === 'false';

    const close = () => {
      modal.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    };

    modal._open = (startIndex) => {
      goTo(startIndex);
      modal.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      modal.focus();
    };

    /* Document-level Escape fallback (fires even if modal lost focus) */
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) close();
    });

    if (prevBtn) prevBtn.addEventListener('click', () => goTo(current - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => goTo(current + 1));

    thumbs.forEach((thumb) => {
      thumb.addEventListener('click', () => goTo(parseInt(thumb.dataset.thumbIndex || '0', 10)));
    });

    modal.querySelectorAll('[data-action="close"]').forEach((btn) => {
      btn.addEventListener('click', close);
    });

    modal.addEventListener('keydown', (e) => {
      switch (e.key) {
        case 'Escape': close(); break;
        case 'ArrowLeft': goTo(current - 1); break;
        case 'ArrowRight': goTo(current + 1); break;
      }
    });

    /* Swipe support */
    if (slidesContainer) {
      let startX = 0;
      slidesContainer.addEventListener('touchstart', (e) => {
        startX = e.changedTouches[0].clientX;
      }, { passive: true });
      slidesContainer.addEventListener('touchend', (e) => {
        const diff = startX - e.changedTouches[0].clientX;
        if (Math.abs(diff) > 50) {
          goTo(diff > 0 ? current + 1 : current - 1);
        }
      }, { passive: true });
    }
  }

  function openLightbox(modal, index) {
    if (modal._open) modal._open(index);
  }
})();
