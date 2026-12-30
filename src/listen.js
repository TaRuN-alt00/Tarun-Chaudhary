/**
 * The sound and its button. This is loaded with the first file, so the music starts together with the loading screen
 * wherever the browser lets a page be heard at once. Everywhere else the loading screen asks for a tap first, because
 * no browser gives a page its voice for less. Then the film and the music start together.
 */
import { createSound } from './scenes/sound.js';

export const sound = createSound();

const { opening } = window;
const button = document.querySelector('#sound');
const memory = {
  get off() { try { return localStorage.getItem('music') === 'off'; } catch { return false; } },
  set off(value) { try { localStorage.setItem('music', value ? 'off' : 'on'); } catch { /* private windows may refuse */ } },
};

if (!('AudioContext' in window) || memory.off) opening.enter();
if ('AudioContext' in window) {
  button.hidden = false;
  const show = () => button.setAttribute('aria-pressed', String(sound.on));
  const signs = ['pointerdown', 'pointerup', 'touchend', 'keydown'];
  const wake = async (event) => {
    if (event && button.contains(event.target)) return;
    if (!await sound.play()) return;
    rest();
    show();
  };
  const greet = async () => {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', greet);
    await wake();
    if (sound.on) {
      opening.enter();
      return;
    }
    const tapped = opening.ask();
    if (!opening.over) opening.fetched.then(() => sound.prepare());
    await tapped;
    if (await sound.play()) sound.cue('stamp');
  };
  const rest = () => {
    for (const sign of signs) removeEventListener(sign, wake, true);
    document.removeEventListener('visibilitychange', greet);
  };
  button.addEventListener('click', async () => {
    rest();
    memory.off = sound.on;
    if (sound.on) sound.stop();
    else await sound.play();
    show();
  });
  if (!memory.off) {
    for (const sign of signs) addEventListener(sign, wake, { capture: true, passive: true });
    // A page that was opened in the background starts when somebody comes to look at it.
    document.addEventListener('visibilitychange', greet);
    greet();
  }
}
