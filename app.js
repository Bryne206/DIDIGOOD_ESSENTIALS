/* What makes the shop an app: installing it, and a word when the connection drops */
import { $, closeButton, el, openDialog } from './ui.js';

const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* the shop works without it */ });

// In the app, the bar above the page matches the white header
if (installed) $('meta[name="theme-color"]').content = '#ffffff';

/* "Get the app", in the phone menu and the footer. Only shown where the browser can install it. */
let offer;
const buttons = [$('#menu'), $('footer nav:last-of-type')].map(place => {
    const button = el('button', { class: 'get-app', type: 'button', hidden: true, onclick: install }, 'Get the app');
    place.append(button);
    return button;
});
const showButtons = on => buttons.forEach(b => { b.hidden = !on; });

async function install() {
    if (!offer) return showSteps();
    const asked = offer;
    offer = null; // the browser lets each offer be used once, and sends another if it is turned down
    showButtons(false);
    await asked.prompt();
}
addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    offer = e;
    showButtons(true);
});
addEventListener('appinstalled', () => showButtons(false));

// iPhones and iPads have no install button for a page to press, so explain where theirs is
if (apple && !installed) showButtons(true);
let steps;
function showSteps() {
    if (!steps) {
        steps = el('dialog', { class: 'steps', 'aria-labelledby': 'steps-title' });
        steps.append(
            closeButton(steps),
            el('img', { src: 'assets/app/apple-touch-icon.png', alt: '', width: 180, height: 180 }),
            el('h2', { id: 'steps-title' }, 'Put Didi Good on your home screen'),
            el('ol', {},
                el('li', {}, 'Open your browser’s Share menu. In Safari it may be behind the ••• button.'),
                el('li', {}, 'Choose “Add to Home Screen”.'),
                el('li', {}, 'Tap “Add”.')));
        document.body.append(steps);
    }
    openDialog(steps);
}

/* The pages open without a connection, but prices and orders need one */
const connection = el('div', { class: 'connection', role: 'status' });
document.body.append(connection);
const offline = () => connection.replaceChildren('You’re offline. Prices and orders need a connection.');
addEventListener('offline', offline);
addEventListener('online', () => connection.replaceChildren('You’re back online.', el('button', { class: 'text-link', type: 'button', onclick: () => location.reload() }, 'Refresh')));
if (!navigator.onLine) offline();
