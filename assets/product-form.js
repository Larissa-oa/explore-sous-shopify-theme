if (!customElements.get('product-form')) {
  customElements.define(
    'product-form',
    class ProductForm extends HTMLElement {
      constructor() {
        super();

        this.form = this.querySelector('form');
        this.variantIdInput.disabled = false;
        this.form.addEventListener('submit', this.onSubmitHandler.bind(this));
        this.cart = document.querySelector('cart-notification') || document.querySelector('cart-drawer');
        this.submitButton = this.querySelector('[type="submit"]');
        this.submitButtonText = this.submitButton.querySelector('span');

        if (document.querySelector('cart-drawer')) this.submitButton.setAttribute('aria-haspopup', 'dialog');

        this.hideErrors = this.dataset.hideErrors === 'true';

        this.productInfo = this.closest('product-info');
        this.crossSellModal = null;
        this.crossSellCartResponse = null;
        this.crossSellSuppressed = false;
        this.datePropertyName = this.productInfo?.dataset.datePropertyNameMain || null;

        if (this.productInfo && this.productInfo.dataset.crossSellModalId) {
          this.crossSellModal = document.getElementById(this.productInfo.dataset.crossSellModalId);
        }

        if (this.crossSellModal) {
          this.crossSellModal.addEventListener('click', this.onCrossSellModalClick.bind(this));
        }
      }

      onSubmitHandler(evt) {
        evt.preventDefault();
        if (this.submitButton.getAttribute('aria-disabled') === 'true') return;

        this.crossSellSuppressed = false;

        this.handleErrorMessage();

        this.submitButton.setAttribute('aria-disabled', true);
        this.submitButton.classList.add('loading');
        this.querySelector('.loading__spinner').classList.remove('hidden');

        const config = fetchConfig('javascript');
        config.headers['X-Requested-With'] = 'XMLHttpRequest';
        delete config.headers['Content-Type'];

        const formData = new FormData(this.form);

        /* Remove main upsell properties from main product add – upsell is added as separate line item */
        ['properties[Upsell Product ID]', 'properties[Upsell Product]', 'properties[Upsell Quantity]', 'properties[Upsell Price]'].forEach((k) => formData.delete(k));

        if (this.cart) {
          formData.append(
            'sections',
            this.cart.getSectionsToRender().map((section) => section.id)
          );
          formData.append('sections_url', window.location.pathname);
          this.cart.setActiveElement(document.activeElement);
        }
        config.body = formData;

        const productInfo = this.closest('product-info');
        const upsellWrapper = productInfo?.querySelector('.product-main-upsell[data-upsell-variant-id]');
        const upsellQty = parseInt(upsellWrapper?.querySelector('[data-upsell-quantity]')?.textContent || '0', 10);

        const doCartUpdate = (response) => {
          if (response.status) {
            publish(PUB_SUB_EVENTS.cartError, {
              source: 'product-form',
              productVariantId: formData.get('id'),
              errors: response.errors || response.description,
              message: response.message,
            });
            this.handleErrorMessage(response.description);

            const soldOutMessage = this.submitButton.querySelector('.sold-out-message');
            if (!soldOutMessage) return;
            this.submitButton.setAttribute('aria-disabled', true);
            this.submitButtonText.classList.add('hidden');
            soldOutMessage.classList.remove('hidden');
            this.error = true;
            return;
          }
          if (!this.cart) {
            window.location = window.routes.cart_url;
            return;
          }

          const startMarker = CartPerformance.createStartingMarker('add:wait-for-subscribers');
          if (!this.error)
            publish(PUB_SUB_EVENTS.cartUpdate, {
              source: 'product-form',
              productVariantId: formData.get('id'),
              cartData: response,
            }).then(() => {
              CartPerformance.measureFromMarker('add:wait-for-subscribers', startMarker);
            });
          this.error = false;
          const quickAddModal = this.closest('quick-add-modal');
          if (quickAddModal) {
            document.body.addEventListener(
              'modalClosed',
              () => {
                setTimeout(() => {
                  CartPerformance.measure("add:paint-updated-sections", () => {
                    this.cart.renderContents(response);
                  });
                });
              },
              { once: true }
            );
            quickAddModal.hide(true);
          } else {
            const shouldOpenCrossSellModal =
              this.crossSellModal &&
              !this.crossSellSuppressed &&
              this.cart &&
              this.cart.tagName === 'CART-DRAWER';

            if (shouldOpenCrossSellModal) {
              this.openCrossSellModal(response);
            } else {
              CartPerformance.measure("add:paint-updated-sections", () => {
                this.cart.renderContents(response);
              });
            }
          }
        };

        const addMainThenUpsell = () =>
          fetch(`${routes.cart_add_url}`, config)
            .then((r) => r.json())
            .then((mainResponse) => {
              if (mainResponse.status) {
                doCartUpdate(mainResponse);
                return;
              }
              if (upsellQty > 0 && upsellWrapper) {
                const upsellVariantId = upsellWrapper.dataset.upsellVariantId;
                const datePropName = upsellWrapper.dataset.datePropertyName || 'Bezorgdatum';
                const dateFieldset = productInfo?.querySelector('[data-date-picker]');
                const checkedDateRadio = dateFieldset?.querySelector('input[type="radio"]:checked');
                const dateValue = checkedDateRadio?.value;

                const upsellConfig = { ...fetchConfig('javascript') };
                upsellConfig.headers = { ...upsellConfig.headers, 'X-Requested-With': 'XMLHttpRequest' };
                delete upsellConfig.headers['Content-Type'];

                const upsellBody = new FormData();
                upsellBody.append('id', upsellVariantId);
                upsellBody.append('quantity', String(upsellQty));
                if (dateValue) upsellBody.append(`properties[${datePropName}]`, dateValue);
                if (this.cart) {
                  upsellBody.append(
                    'sections',
                    this.cart.getSectionsToRender().map((s) => s.id)
                  );
                  upsellBody.append('sections_url', window.location.pathname);
                }

                return fetch(`${routes.cart_add_url}`, {
                  ...upsellConfig,
                  body: upsellBody,
                })
                  .then((r) => r.json())
                  .then((upsellResponse) => {
                    doCartUpdate(upsellResponse);
                  });
              } else {
                doCartUpdate(mainResponse);
              }
            });

        addMainThenUpsell()
          .catch((e) => {
            console.error(e);
          })
          .finally(() => {
            this.submitButton.classList.remove('loading');
            if (this.cart && this.cart.classList.contains('is-empty')) this.cart.classList.remove('is-empty');
            if (!this.error) this.submitButton.removeAttribute('aria-disabled');
            this.querySelector('.loading__spinner').classList.add('hidden');

            CartPerformance.measureFromEvent("add:user-action", evt);
          });
      }

      openCrossSellModal(cartResponse) {
        if (!this.crossSellModal) return;
        document.dispatchEvent(new CustomEvent('product-mobile-drawer:request-close', { bubbles: true }));
        this.crossSellCartResponse = cartResponse;
        this.resetCrossSellModalItems();
        if (typeof this.crossSellModal.show === 'function') {
          this.crossSellModal.show(this.submitButton);
        } else {
          this.crossSellModal.setAttribute('open', 'true');
        }
      }

      resetCrossSellModalItems() {
        this.crossSellModal?.querySelectorAll('[data-cross-sell-item]').forEach((item) => {
          if (!item.querySelector('[data-cross-sell-picker]')) return;
          this.setCrossSellItemQuantity(item, 0);
        });
      }

      setCrossSellItemQuantity(item, qty) {
        const safe = Math.max(0, Math.min(99, parseInt(String(qty), 10) || 0));
        item.dataset.crossSellQty = String(safe);
        const fab = item.querySelector('[data-cross-sell-open]');
        const stepper = item.querySelector('[data-cross-sell-stepper]');
        const display = item.querySelector('[data-cross-sell-qty-display]');
        const badge = item.querySelector('[data-cross-sell-added]');
        if (safe <= 0) {
          fab?.classList.remove('hidden');
          stepper?.classList.add('hidden');
          badge?.classList.add('hidden');
        } else {
          fab?.classList.add('hidden');
          stepper?.classList.remove('hidden');
          if (display) display.textContent = String(safe);
          badge?.classList.remove('hidden');
        }
      }

      getCrossSellDateContext() {
        const productInfo = this.productInfo || this.closest('product-info');
        const dateFieldset = productInfo?.querySelector('[data-date-picker]');
        const checkedDateRadio = dateFieldset?.querySelector('input[type="radio"]:checked');
        const dateValue = checkedDateRadio?.value;
        const datePropName =
          this.datePropertyName ||
          this.crossSellModal?.dataset.datePropertyName ||
          'Bezorgdatum';
        return { dateValue, datePropName };
      }

      crossSellFetchAdd(variantId, quantity) {
        const { dateValue, datePropName } = this.getCrossSellDateContext();
        const upsellConfig = { ...fetchConfig('javascript') };
        upsellConfig.headers = {
          ...upsellConfig.headers,
          'X-Requested-With': 'XMLHttpRequest',
        };
        delete upsellConfig.headers['Content-Type'];

        const upsellBody = new FormData();
        upsellBody.append('id', variantId);
        upsellBody.append('quantity', String(quantity));
        if (dateValue && datePropName) {
          upsellBody.append(`properties[${datePropName}]`, dateValue);
        }
        if (this.cart) {
          upsellBody.append(
            'sections',
            this.cart.getSectionsToRender().map((s) => s.id)
          );
          upsellBody.append('sections_url', window.location.pathname);
        }
        upsellConfig.body = upsellBody;
        return fetch(`${routes.cart_add_url}`, upsellConfig).then((r) => r.json());
      }

      closeCrossSellModal(renderCart = true) {
        if (!this.crossSellModal) return;
        this.crossSellSuppressed = true;
        if (typeof this.crossSellModal.hide === 'function') {
          this.crossSellModal.hide();
        } else {
          this.crossSellModal.removeAttribute('open');
        }

        if (renderCart && this.cart && this.crossSellCartResponse) {
          CartPerformance.measure("add:paint-updated-sections", () => {
            this.cart.renderContents(this.crossSellCartResponse);
          });
        }
      }

      onCrossSellModalClick(event) {
        const openBtn = event.target.closest('[data-cross-sell-open]');
        if (openBtn) {
          event.preventDefault();
          const item = openBtn.closest('[data-cross-sell-item]');
          if (item) this.setCrossSellItemQuantity(item, 1);
          return;
        }

        const minusBtn = event.target.closest('[data-cross-sell-minus]');
        if (minusBtn) {
          event.preventDefault();
          const item = minusBtn.closest('[data-cross-sell-item]');
          if (item) {
            const cur = parseInt(item.dataset.crossSellQty || '0', 10);
            this.setCrossSellItemQuantity(item, cur - 1);
          }
          return;
        }

        const plusBtn = event.target.closest('[data-cross-sell-plus]');
        if (plusBtn) {
          event.preventDefault();
          const item = plusBtn.closest('[data-cross-sell-item]');
          if (item) {
            const cur = parseInt(item.dataset.crossSellQty || '0', 10);
            this.setCrossSellItemQuantity(item, cur + 1);
          }
          return;
        }

        const continueBtn = event.target.closest('[data-cross-sell-continue]');
        if (continueBtn) {
          event.preventDefault();
          this.handleCrossSellContinue(continueBtn);
          return;
        }

        const closeButton = event.target.closest('[data-cross-sell-close]');
        if (closeButton) {
          event.preventDefault();
          this.closeCrossSellModal(true);
        }
      }

      handleCrossSellContinue(button) {
        if (!this.cart) {
          this.closeCrossSellModal(true);
          return;
        }

        const selections = [...this.crossSellModal.querySelectorAll('[data-cross-sell-item]')]
          .map((item) => ({
            variantId: item.dataset.variantId,
            qty: parseInt(item.dataset.crossSellQty || '0', 10),
          }))
          .filter((s) => s.variantId && s.qty > 0);

        if (selections.length === 0) {
          this.closeCrossSellModal(true);
          return;
        }

        const spinner = button.querySelector('.loading__spinner');
        button.setAttribute('aria-disabled', 'true');
        button.classList.add('loading');
        spinner?.classList.remove('hidden');

        const applyResponse = (response, variantId) => {
          if (response.status) {
            publish(PUB_SUB_EVENTS.cartError, {
              source: 'product-form',
              productVariantId: variantId,
              errors: response.errors || response.description,
              message: response.message,
            });
            this.handleErrorMessage(response.description);
            return false;
          }
          const startMarker = CartPerformance.createStartingMarker('add:wait-for-subscribers');
          publish(PUB_SUB_EVENTS.cartUpdate, {
            source: 'product-form',
            productVariantId: variantId,
            cartData: response,
          }).then(() => {
            CartPerformance.measureFromMarker('add:wait-for-subscribers', startMarker);
          });
          this.crossSellCartResponse = response;
          this.error = false;
          return true;
        };

        const chain = selections.reduce(
          (promise, { variantId, qty }) =>
            promise.then(() =>
              this.crossSellFetchAdd(variantId, qty).then((response) => {
                if (!applyResponse(response, variantId)) {
                  throw new Error('cross_sell_add_failed');
                }
              })
            ),
          Promise.resolve()
        );

        chain
          .then(() => {
            this.closeCrossSellModal(true);
          })
          .catch((e) => {
            if (e?.message !== 'cross_sell_add_failed') console.error(e);
            this.closeCrossSellModal(true);
          })
          .finally(() => {
            button.classList.remove('loading');
            button.removeAttribute('aria-disabled');
            spinner?.classList.add('hidden');
          });
      }

      handleErrorMessage(errorMessage = false) {
        if (this.hideErrors) return;

        this.errorMessageWrapper =
          this.errorMessageWrapper || this.querySelector('.product-form__error-message-wrapper');
        if (!this.errorMessageWrapper) return;
        this.errorMessage = this.errorMessage || this.errorMessageWrapper.querySelector('.product-form__error-message');

        this.errorMessageWrapper.toggleAttribute('hidden', !errorMessage);

        if (errorMessage) {
          this.errorMessage.textContent = errorMessage;
        }
      }

      toggleSubmitButton(disable = true, text) {
        if (disable) {
          this.submitButton.setAttribute('disabled', 'disabled');
          if (text) this.submitButtonText.textContent = text;
        } else {
          this.submitButton.removeAttribute('disabled');
          this.submitButtonText.textContent = window.variantStrings.addToCart;
        }
      }

      get variantIdInput() {
        return this.form.querySelector('[name=id]');
      }
    }
  );
}
