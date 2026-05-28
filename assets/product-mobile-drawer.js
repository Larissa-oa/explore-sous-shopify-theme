/**
 * Mobile main product: moves product__info-card, main upsell, and buy row into a bottom sheet.
 * Single DOM for forms/variant pickers; desktop layout unchanged.
 */
(function () {
  const MQ = '(max-width: 749px)';
  /** Dispatched when cart drawer opens or cross-sell modal opens — close configure sheet if it is open. */
  const REQUEST_CLOSE_EVENT = 'product-mobile-drawer:request-close';

  class ProductMobileDrawerController {
    /**
     * @param {HTMLElement} productInfo
     */
    constructor(productInfo) {
      this.productInfo = productInfo;
      this.drawer = productInfo.querySelector('[data-product-mobile-drawer]');
      this.cardSlot = productInfo.querySelector('[data-product-card-slot]');
      this.upsellSlot = productInfo.querySelector('[data-product-upsell-slot]');
      this.buySlot = productInfo.querySelector('[data-product-buy-slot]');
      this.drawerBody = productInfo.querySelector('[data-product-drawer-body]');
      this.drawerFooter = productInfo.querySelector('[data-product-drawer-footer]');
      this.openButton = productInfo.querySelector('[data-product-drawer-open]');
      this.sticky = productInfo.querySelector('[data-product-sticky-buy]');
      this.stickyApps = productInfo.querySelector('[data-product-sticky-apps]');
      this.sectionId = productInfo.dataset.section;

      if (!this.drawer || !this.cardSlot || !this.buySlot || !this.drawerBody || !this.drawerFooter || !this.openButton) {
        return;
      }

      this.mq = window.matchMedia(MQ);
      this.submitButton = productInfo.querySelector(`#ProductSubmitButton-${this.sectionId}`);
      this.stickyLabel = productInfo.querySelector('[data-sticky-atc-text]');
      this.closeTargets = productInfo.querySelectorAll('[data-product-drawer-close]');

      this._onOpen = this.open.bind(this);
      this._onClose = this.close.bind(this);
      this._onKeydown = this.onKeydown.bind(this);
      this._onMqChange = () => this.applyLayout();
      this._onRequestClose = () => {
        if (!this.drawer.hasAttribute('hidden')) this.close();
      };

      document.addEventListener(REQUEST_CLOSE_EVENT, this._onRequestClose);
      this.openButton.addEventListener('click', this._onOpen);
      this.closeTargets.forEach((el) => el.addEventListener('click', this._onClose));

      if (typeof subscribe === 'function' && window.PUB_SUB_EVENTS?.variantChange) {
        this._unsubVariant = subscribe(window.PUB_SUB_EVENTS.variantChange, () => this.syncStickyLabel());
      }

      this.mq.addEventListener('change', this._onMqChange);

      this.applyLayout();
      this.syncStickyLabel();
      this.syncStickyState();

      if (this.submitButton) {
        const mo = new MutationObserver(() => {
          this.syncStickyLabel();
          this.syncStickyState();
        });
        mo.observe(this.submitButton, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['disabled', 'aria-disabled', 'class']
        });
      }
    }

    resetDrawerUi() {
      this.drawer.setAttribute('hidden', '');
      this.drawer.setAttribute('aria-hidden', 'true');
      this.openButton.setAttribute('aria-expanded', 'false');
      const dateStepRoot = this.drawer.querySelector('[data-date-step-root]');
      if (dateStepRoot) {
        dateStepRoot.classList.remove('is-date-step-open');
        dateStepRoot.querySelectorAll('[data-date-picker].is-date-step-active').forEach((el) => {
          el.classList.remove('is-date-step-active');
        });
      }
      if (this.sticky) this.sticky.removeAttribute('hidden');
      document.body.style.overflow = '';
      document.body.classList.remove('product-mobile-drawer-open');
      document.removeEventListener('keydown', this._onKeydown);
    }

    syncStickyLabel() {
      if (!this.stickyLabel || !this.submitButton) return;
      const source = this.submitButton.querySelector('[data-atc-text]') || this.submitButton;
      const text = source.textContent.replace(/\s+/g, ' ').trim();
      this.stickyLabel.textContent = text;
    }

    syncStickyState() {
      if (!this.openButton || !this.submitButton) return;
      const isDisabled =
        this.submitButton.hasAttribute('disabled') || this.submitButton.getAttribute('aria-disabled') === 'true';
      this.openButton.disabled = isDisabled;
      this.openButton.setAttribute('aria-disabled', isDisabled ? 'true' : 'false');
    }

    applyLayout() {
      if (this.mq.matches) {
        this.moveIntoDrawer();
      } else {
        this.moveToInlineSlots();
        this.resetDrawerUi();
      }
    }

    moveIntoDrawer() {
      const card = this.cardSlot.firstElementChild;
      if (card) this.drawerBody.appendChild(card);

      const upsell = this.upsellSlot && this.upsellSlot.firstElementChild;
      if (upsell) this.drawerBody.appendChild(upsell);

      const buyRow = this.buySlot.querySelector('.product__buy-buttons-row');
      if (!buyRow) return;

      const main = buyRow.querySelector('.product__buy-buttons-main');
      const apps = buyRow.querySelector('.product__buy-buttons-apps');

      if (main) this.drawerFooter.appendChild(main);
      if (apps && this.stickyApps) this.stickyApps.appendChild(apps);
      buyRow.remove();
    }

    moveToInlineSlots() {
      const card = this.drawerBody.querySelector('.product__info-card');
      if (card && this.cardSlot) this.cardSlot.appendChild(card);

      const upsell = this.drawerBody.querySelector('.product-main-upsell');
      if (upsell && this.upsellSlot) this.upsellSlot.appendChild(upsell);

      const main = this.drawerFooter.querySelector('.product__buy-buttons-main');
      const apps = this.stickyApps ? this.stickyApps.querySelector('.product__buy-buttons-apps') : null;

      if (!main && !apps) return;

      const row = document.createElement('div');
      row.className = 'product__buy-buttons-row';
      if (main) row.appendChild(main);
      if (apps) row.appendChild(apps);
      this.buySlot.appendChild(row);
    }

    open() {
      if (!this.mq.matches) return;
      this.moveIntoDrawer();
      this.drawer.removeAttribute('hidden');
      this.drawer.setAttribute('aria-hidden', 'false');
      this.openButton.setAttribute('aria-expanded', 'true');
      if (this.sticky) this.sticky.setAttribute('hidden', '');
      document.body.style.overflow = 'hidden';
      document.body.classList.add('product-mobile-drawer-open');

      const closeBtn = this.drawer.querySelector('.product__configure-drawer__close');
      if (closeBtn) closeBtn.focus({ preventScroll: true });

      document.addEventListener('keydown', this._onKeydown);
    }

    close() {
      this.resetDrawerUi();
      if (this.mq.matches) {
        this.openButton.focus({ preventScroll: true });
      }
    }

    onKeydown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.close();
      }
    }
  }

  function init() {
    document.querySelectorAll('product-info.product-info--mobile-buy').forEach((el) => {
      if (el.dataset.mobileDrawerInit === '1') return;
      el.dataset.mobileDrawerInit = '1';
      new ProductMobileDrawerController(el);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
