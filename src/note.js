/**
 * The blank page: a visitor writes a note and it goes straight to the owner, sealed in his envelope. No address
 * is asked for.
 * On the deployed site Netlify Forms receives it. On localhost the small inbox in vite.config.js does.
 */
export function setupNote(form, { onKey, onSend, onSent, onAgain }) {
  const button = form.querySelector('button[type=submit]');
  const status = form.querySelector('.statement-status');
  const text = form.querySelector('textarea');
  const signed = form.querySelector('[name=signed]');
  const wrong = form.querySelector('.field-note');
  const again = form.querySelector('.again');
  const label = button.textContent;
  form.noValidate = true;

  function complain(message) {
    wrong.textContent = message;
    text.setAttribute('aria-invalid', String(Boolean(message)));
  }

  form.addEventListener('input', () => {
    if (text.value.trim()) complain('');
    onKey?.();
  });

  again.addEventListener('click', () => {
    form.classList.remove('is-sent');
    onAgain?.();
    status.textContent = '';
    text.focus({ preventScroll: true });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.matches('.is-sending, .is-sent')) return;
    if (!text.value.trim()) {
      complain('The page is still blank.');
      text.focus();
      return;
    }
    form.classList.add('is-sending');
    button.setAttribute('aria-disabled', 'true');
    button.textContent = 'Listening at the door';
    status.textContent = '';
    const laid = onSend?.();
    try {
      const response = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(new FormData(form)).toString(),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`The note was refused with ${response.status}`);
      await laid;
      const name = signed.value.trim();
      const letter = { note: text.value, name };
      form.reset();
      form.classList.add('is-sent');
      status.textContent = name ? `He has it now, ${name}. He knows you were here.` : 'He has it now. You were never here.';
      again.focus({ preventScroll: true });
      onSent?.(letter);
    } catch {
      status.textContent = 'It did not go through. Your words are still here, so try once more.';
    }
    form.classList.remove('is-sending');
    button.removeAttribute('aria-disabled');
    button.textContent = label;
  });
}
