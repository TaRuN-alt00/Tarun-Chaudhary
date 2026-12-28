/**
 * The first file. The film and the music go first on the line, and the rest of the page is fetched while they play.
 */
import './styles/main.css';
import './listen.js';

const root = document.documentElement;
await window.opening.fetched;
const held = root.classList.contains('is-fetching');
root.classList.remove('is-fetching');
/** The browser looks for the section in the address too early: before the page is there, and before the sections have their full height. */
const arrive = () => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); };
if (held) arrive();
await import('./main.js');
arrive();
