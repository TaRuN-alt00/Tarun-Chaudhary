/**
 * The first file. The film goes first on the line, and the rest of the page is fetched while it plays.
 */
import './styles/main.css';

const root = document.documentElement;
await window.opening.fetched;
const held = root.classList.contains('is-fetching');
root.classList.remove('is-fetching');
// The browser looked for the section in the address while the page was still away.
if (held && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
await import('./main.js');
