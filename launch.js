/* The opening of the installed app. The logo part is CSS, so it starts before any script has loaded. */
import { $, still } from './ui.js';
import { makeSuds, squeegee } from './suds.js';

const page = document.documentElement;
export const launching = page.classList.contains('launching');

const LOGO = 1400;    // the logo is on screen at least this long, counted from when the page opened
const PATIENCE = 4500; // a slow connection doesn't hold the shop back longer than this
const WAITING = .28;  // how high the suds stand while the shop loads, just under the logo
const CREST = 80;

/** Shows the opening until the given promises settle, then wipes it away. A tap skips it. */
export async function launch(work) {
    const screen = $('.launch');
    screen.classList.add('is-running');
    page.style.overflow = 'hidden';
    const finish = () => {
        page.style.overflow = '';
        page.classList.remove('launching');
        screen.remove();
    };
    screen.addEventListener('click', finish);

    let settled = 0;
    const loaded = Promise.all(work.map(job => Promise.resolve(job).catch(() => {}).then(() => { settled++; })));
    const until = time => new Promise(done => setTimeout(done, Math.max(0, time - performance.now())));
    let ready = false;
    const go = Promise.all([Promise.race([loaded, until(PATIENCE)]), until(LOGO)]).then(() => { ready = true; });
    if (still) return go.then(finish);

    const w = screen.clientWidth;
    const h = screen.clientHeight;
    const suds = makeSuds(w, h, CREST);
    suds.className = 'suds';
    screen.append(suds);

    // The suds climb with the loading, then cover the window once everything is in
    await new Promise(covered => {
        let level = 0, speed = 0, last;
        function rise(now) {
            const step = Math.min(.05, (now - (last ?? now)) / 1000);
            last = now;
            const goal = ready ? 1 : WAITING * settled / work.length;
            const wanted = ready ? 2.2 : Math.min(.45, (goal - level) * 4);
            speed += (wanted - speed) * Math.min(1, step * 7);
            level = Math.min(1, level + Math.max(0, speed) * step);
            suds.style.transform = `translateY(${(1 - level) * 100}%)`;
            if (level < 1 && screen.isConnected) requestAnimationFrame(rise); else covered();
        }
        requestAnimationFrame(rise);
    });
    if (!screen.isConnected) return;

    const pane = document.createElement('canvas');
    pane.width = w;
    pane.height = h;
    pane.getContext('2d').drawImage(suds, 0, -CREST);
    suds.replaceWith(pane);
    screen.classList.add('is-wiping');
    page.style.overflow = '';
    await squeegee(pane);
    finish();
}
