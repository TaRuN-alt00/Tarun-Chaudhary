/** The UV lamp. Five fingerprints are hidden on the page; each one is a fact. */
const CLUES = {
  hero: 'He has solved more than 200 problems in data structures and algorithms.',
  subject: 'School records recovered. Class XII: 81.4%. Class X: 88.4%.',
  evidence: 'Three of these exhibits guard themselves with more than 420 automated tests between them.',
  timeline: 'Before you scroll, the watch shows the time where you are. It knew before you told it anything.',
  identities: 'Same prints on the king, the screens, the strings, the drone and the great door. There was never anyone else.',
};

function fingerprint() {
  let d = '';
  for (let i = 0; i < 9; i += 1) {
    const r = 4 + i * 4.4;
    const gap = 0.35 + 0.3 * Math.abs(Math.sin(i * 2.3));
    for (const [from, to] of [[Math.PI * 0.92, Math.PI * 2 - gap * 0.6], [Math.PI * 2 - gap * 0.3, Math.PI * 2.1]]) {
      for (let a = from, first = true; a <= to; a += 0.12, first = false) {
        d += `${first ? 'M' : 'L'}${(50 + Math.cos(a) * r).toFixed(1)} ${(52 + Math.sin(a) * r * 1.12).toFixed(1)}`;
      }
    }
    const drop = 26 + 7 * Math.sin(i * 1.9);
    d += `M${50 - r} ${57}q${-1 - i * 0.2} ${drop * 0.6} ${2 + i * 0.5} ${drop + 12 - i * 2}M${50 + r} ${57}q${1 + i * 0.3} ${drop * 0.5} ${-1 - i * 0.6} ${drop + 14 - i * 2}`;
  }
  return `<svg viewBox="0 0 100 126" aria-hidden="true"><path d="${d}"/></svg>`;
}

export function setupLamp({ onSolved }) {
  const button = document.querySelector('#lamp');
  const uv = document.querySelector('.uv');
  const note = document.querySelector('.clue');
  const prints = [...document.querySelectorAll('.print')];
  const found = new Set();
  const root = document.documentElement;
  let timer;

  function say(text, detail) {
    note.replaceChildren(text);
    const small = document.createElement('small');
    small.textContent = detail;
    note.append(small);
    note.classList.add('is-open');
    clearTimeout(timer);
    timer = setTimeout(() => note.classList.remove('is-open'), 7000);
  }
  const progress = () => {
    const left = prints.length - found.size;
    return left ? `${found.size} of ${prints.length} fingerprints found` : 'All fingerprints found. Read the last page again.';
  };

  button.hidden = false;
  button.addEventListener('click', () => {
    const on = root.classList.toggle('is-uv');
    button.setAttribute('aria-pressed', String(on));
    if (on) say('Someone left fingerprints on this page. Look around and touch them.', progress());
    else note.classList.remove('is-open');
  });

  const aim = (event) => {
    if (!root.classList.contains('is-uv')) return;
    uv.style.setProperty('--ux', `${event.clientX}px`);
    uv.style.setProperty('--uy', `${event.clientY}px`);
  };
  addEventListener('pointermove', aim, { passive: true });
  addEventListener('pointerdown', aim, { passive: true });

  for (const print of prints) {
    print.insertAdjacentHTML('beforeend', fingerprint());
    print.addEventListener('click', () => {
      found.add(print.dataset.print);
      print.classList.add('is-found');
      say(CLUES[print.dataset.print], progress());
      if (found.size < prints.length) return;
      root.classList.remove('is-uv');
      button.setAttribute('aria-pressed', 'false');
      onSolved();
    });
  }
}
