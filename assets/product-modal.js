if (!customElements.get('product-modal')) {
  customElements.define(
    'product-modal',
    class ProductModal extends ModalDialog {
      constructor() {
        super();
        this.querySelector('.product-media-modal__back')?.addEventListener('click', () => this.hide());
      }

      hide() {
        super.hide();
      }

      show(opener) {
        super.show(opener);
        this.showActiveMedia();
      }

      showActiveMedia() {
        const openerId = this.openedBy.getAttribute('data-media-id');
        this.querySelectorAll('[data-media-id]').forEach((element) => {
          element.classList.remove('active');
        });
        const target = this.querySelector(`[data-media-id="${openerId}"]`);
        if (!target) return;

        target.classList.add('active');

        const scrollTarget = target.closest('.mosaic-cell') || target;
        scrollTarget.scrollIntoView({ block: 'nearest' });

        const container = this.querySelector('[role="document"]');
        if (container && !container.classList.contains('product-media-modal__content--mosaic')) {
          container.scrollLeft = (target.width - container.clientWidth) / 2;
        }

        const deferred =
          target.nodeName === 'DEFERRED-MEDIA'
            ? target
            : target.querySelector('deferred-media') || target.querySelector('product-model');
        const activeMediaTemplate = deferred?.querySelector('template');
        const activeMediaContent = activeMediaTemplate ? activeMediaTemplate.content : null;

        if (
          deferred?.nodeName === 'DEFERRED-MEDIA' &&
          activeMediaContent &&
          activeMediaContent.querySelector('.js-youtube')
        )
          deferred.loadContent();
      }
    }
  );
}
