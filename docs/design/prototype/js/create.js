/* Create production page behavior */

document.addEventListener('DOMContentLoaded', () => {
  const cards = document.querySelectorAll('.format-card');
  const continueBtn = document.getElementById('continueBtn');
  const selectedLabel = document.getElementById('selectedFormat');

  cards.forEach(card => {
    const select = () => {
      cards.forEach(c => {
        c.classList.remove('is-selected');
        c.setAttribute('aria-pressed', 'false');
      });
      card.classList.add('is-selected');
      card.setAttribute('aria-pressed', 'true');
      selectedLabel.textContent = card.getAttribute('data-name');
      App.toast(`${card.getAttribute('data-name')} selected`, 'neutral');
    };
    card.addEventListener('click', select);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
    });
  });

  continueBtn.addEventListener('click', () => {
    const selected = document.querySelector('.format-card.is-selected');
    if (!selected) {
      e.preventDefault();
      App.toast('Pick a format first', 'error');
      return;
    }
    // Navigation happens via onclick attribute; this just confirms the choice
  });
});
