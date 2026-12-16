/* Production brief behavior */

document.addEventListener('DOMContentLoaded', () => {
  // Audience + objective chips — single-select per group
  document.querySelectorAll('.chips').forEach(group => {
    group.querySelectorAll('.chip').forEach(chip => {
      chip.addEventListener('click', () => {
        group.querySelectorAll('.chip').forEach(c => {
          c.classList.remove('is-active');
          c.setAttribute('aria-checked', 'false');
        });
        chip.classList.add('is-active');
        chip.setAttribute('aria-checked', 'true');
      });
    });
  });

  // Ratio cards — single select
  const ratioGroup = document.querySelector('.ratio-grid');
  if (ratioGroup) {
    ratioGroup.querySelectorAll('.ratio-card').forEach(card => {
      card.addEventListener('click', () => {
        ratioGroup.querySelectorAll('.ratio-card').forEach(c => {
          c.classList.remove('is-active');
          c.setAttribute('aria-checked', 'false');
        });
        card.classList.add('is-active');
        card.setAttribute('aria-checked', 'true');
      });
    });
  }

  // Duration slider ↔ input sync
  const dur = document.getElementById('durationInput');
  const rng = document.getElementById('durationRange');
  if (dur && rng) {
    const sync = (v) => {
      dur.value = v;
      rng.value = v;
      updateSummaryDuration(v);
    };
    dur.addEventListener('input', () => sync(Math.min(+dur.value, +rng.max)));
    rng.addEventListener('input', () => sync(rng.value));
  }

  // Idea char counter
  const idea = document.getElementById('ideaInput');
  const counter = document.getElementById('ideaCount');
  if (idea && counter) {
    const update = () => {
      const n = idea.value.length;
      const secs = Math.round(n / 5.6);
      counter.textContent = `${n} chars · ~${secs} s narration`;
    };
    idea.addEventListener('input', update);
    update();
  }

  // Suggestion "Apply" buttons
  document.querySelectorAll('.suggestion .btn--ghost').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.textContent = 'Applied';
      btn.classList.remove('btn--ghost');
      btn.classList.add('btn--secondary');
      btn.disabled = true;
      App.toast('Suggestion applied to brief', 'success');
    });
  });

  // Generate button — confirm before navigation
  const gen = document.getElementById('generateBtn');
  if (gen) {
    gen.addEventListener('click', () => {
      App.toast('Generating teaching plan…', 'neutral');
    });
  }

  function updateSummaryDuration(v) {
    const dd = document.querySelector('.summary__row:nth-child(2) dd');
    if (dd) dd.textContent = `${v} s`;
  }
});
