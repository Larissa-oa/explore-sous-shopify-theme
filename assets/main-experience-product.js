(() => {
  document.querySelectorAll('[data-experience-intro-toggle]').forEach((toggle) => {
    const content = toggle.closest('.experience-read-more')?.querySelector('[data-experience-intro]');
    if (!content) return;

    let expanded = false;
    const update = () => {
      const isOverflowing = content.scrollHeight > content.clientHeight + 1;
      toggle.hidden = !expanded && !isOverflowing;
    };

    toggle.addEventListener('click', () => {
      expanded = !expanded;
      content.classList.toggle('is-expanded', expanded);
      toggle.setAttribute('aria-expanded', String(expanded));
      const seeMore = toggle.querySelector('[data-see-more]');
      const seeLess = toggle.querySelector('[data-see-less]');
      if (seeMore) seeMore.hidden = expanded;
      if (seeLess) seeLess.hidden = !expanded;
      update();
    });

    update();
    window.addEventListener('resize', update);
  });

  document.querySelectorAll('[data-menu-modal-open]').forEach((button) => {
    const id = button.getAttribute('data-menu-modal-open');
    const modal = document.getElementById(id);
    if (!modal) return;

    button.addEventListener('click', () => {
      if (typeof modal.showModal === 'function') modal.showModal();
    });
  });

  document.querySelectorAll('[data-menu-modal-close]').forEach((button) => {
    button.addEventListener('click', () => {
      button.closest('dialog')?.close();
    });
  });
})();
