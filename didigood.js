import { $, $$, api, day, el, field, form, logo, still } from './ui.js';
import { addToBasket, card, loadProducts, price, promoLink, promoReach } from './shop.js';

/* Suds: cover the hero in foam, then clean it off with one squeegee stroke */
const foam = $('.foam');

function drawBubble(ctx, x, y, r) {
    const g = ctx.createRadialGradient(x - r * .3, y - r * .35, r * .1, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(.7, '#f1fbf6');
    g.addColorStop(1, '#cdeadd');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
}

function runFoam() {
    const w = foam.width = foam.clientWidth;
    const h = foam.height = foam.clientHeight;
    const ctx = foam.getContext('2d');
    if (!w || !ctx) return foam.classList.add('is-done');

    const suds = document.createElement('canvas');
    suds.width = w;
    suds.height = h;
    const s = suds.getContext('2d');
    s.fillStyle = '#e6f6ee';
    s.fillRect(0, 0, w, h);
    const count = Math.min(1500, Math.round(w * h / 620));
    for (let i = 0; i < count; i++) {
        drawBubble(s, Math.random() * w, Math.random() * h, 5 + Math.random() ** 3 * 38);
    }
    ctx.drawImage(suds, 0, 0);
    foam.classList.add('is-ready');

    // The blade snakes down the pane in passes, like cleaning a window
    const passes = w > 860 ? 3 : 4;
    const band = h / passes;
    const blade = band * 1.12;
    const duration = passes * 480;
    const ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
    const margin = 60;
    let start, lastPass = 0, lastX = -margin;

    const clearTo = (pass, from, to) => {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillRect(Math.min(from, to), pass * band - blade * .06, Math.abs(to - from) + 1, blade);
    };
    const edge = (pass, goingRight) => goingRight ? w + margin : -margin;

    function frame(now) {
        start ??= now + 250;
        const t = Math.max(0, now - start) / duration * passes;
        const pass = Math.min(passes - 1, Math.floor(t));
        const right = pass % 2 === 0;
        while (lastPass < pass) {
            clearTo(lastPass, lastX, edge(lastPass, lastPass % 2 === 0));
            lastPass++;
            lastX = edge(lastPass, lastPass % 2 !== 0);
        }
        const p = ease(Math.min(1, t - pass));
        const x = right ? -margin + p * (w + 2 * margin) : w + margin - p * (w + 2 * margin);
        clearTo(pass, lastX, x);
        lastX = x;
        tool.style.transform = `translate(${x}px, ${pass * band - blade * .06}px)`;
        if (t < passes) return requestAnimationFrame(frame);
        foam.classList.add('is-done');
        tool.remove();
    }

    const tool = document.createElement('div');
    tool.style.cssText = `position:absolute;left:-7px;top:0;z-index:2;width:14px;height:${blade}px;border-radius:7px;background:#14532d;pointer-events:none;transform:translate(-80px,0)`;
    foam.after(tool);
    requestAnimationFrame(frame);
}
if (still) foam.classList.add('is-done'); else runFoam();

/* Hero: choosing a bottle brings it forward and wipes in its colour */
const hero = $('.hero');
const backdrop = $('.hero-field');
const bottles = $$('.bottle');
const picks = $$('.pick');
const colours = ['#a8e6cf', '#9fd0f7', '#ffd75e'];

function choose(n) {
    if (n === +hero.dataset.current) return;
    hero.dataset.current = n;
    bottles.forEach((b, i) => {
        b.dataset.slot = (i - n + 3) % 3;
        b.setAttribute('aria-pressed', i === n);
    });
    picks.forEach((p, i) => p.classList.toggle('is-on', i === n));

    const layer = document.createElement('span');
    layer.style.background = colours[n];
    backdrop.append(layer);
    const settle = () => {
        // A newer wipe on top owns the final colour
        if (layer.nextElementSibling) return;
        hero.style.setProperty('--field', colours[n]);
        backdrop.replaceChildren();
    };
    if (still) return settle();
    layer.animate(
        { clipPath: ['polygon(0 0, 0 0, -20% 100%, 0 100%)', 'polygon(0 0, 120% 0, 100% 100%, 0 100%)'] },
        { duration: 800, easing: 'cubic-bezier(.65, 0, .2, 1)', fill: 'forwards' }
    ).onfinish = settle;
}
bottles.forEach((b, i) => b.addEventListener('click', () => choose(i)));
$$('[data-turn]').forEach(b => b.addEventListener('click', () => choose((+hero.dataset.current + +b.dataset.turn + 3) % 3)));

/* Order buttons fill the basket. Without the shop's data they stay links to the product page. */
$$('[data-add]').forEach(a => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    addToBasket(a.dataset.add);
}));

/* Prices in the page are a starting point. The dashboard has the last word. */
loadProducts().then(products => $$('[data-price]').forEach(node => {
    const p = products.find(item => item.slug === node.dataset.price);
    if (p) return node.replaceChildren(...price(p).childNodes);
    const button = node.parentElement.querySelector('.btn');
    node.textContent = 'Not on sale right now';
    button.remove();
})).catch(() => {});

/* Shelf Favourites */
loadProducts().then(products => $('#favourites .grid').append(...products.filter(p => p.price !== null).slice(0, 8).map(p => card(p))))
    .catch(() => { $('#favourites').hidden = true; });

/* Promos. One for a category or the whole shop borrows a photo from a product it covers. */
Promise.all([api('promos'), loadProducts()]).then(([promos, products]) => {
    if (!promos.length) return;
    $('.promo-list').append(...promos.map((p, i) => {
        const image = p.image || products.find(x => x.image && (!p.category || x.category === p.category))?.image;
        return el('li', { class: `promo field-${['yellow', 'mint', 'blue'][i % 3]}` },
            el('div', { class: 'promo-copy' },
                p.percent_off !== null && el('p', { class: 'promo-off' }, `${p.percent_off}% off`),
                el('h3', {}, p.title),
                p.body && el('p', {}, p.body),
                el('p', { class: 'promo-reach' }, [promoReach(p), p.ends_on && `Ends ${day(p.ends_on)}`].filter(Boolean).join('. ')),
                el('a', { class: 'btn btn-small btn-light', href: promoLink(p) }, p.slug ? 'See it' : 'Shop now')),
            el('div', { class: 'promo-art' }, image && el('img', { src: image, alt: '' })));
    }));
    $('.promos').hidden = false;
}).catch(() => {});

/* Say Hello */
const ask = new URLSearchParams(location.search).get('ask');
const opening = ask === 'password' ? 'Hello, I forgot my password. Please give me a new one.' : ask ? `Hello, I’d like to order ${ask}. What sizes and prices do you have?` : '';
const hello = $('#hello-form');
hello.replaceChildren(logo(), form({
    action: 'Send message',
    children: [
        field('Your name', { name: 'name', autocomplete: 'name', maxlength: 80, required: true }),
        field('Phone number', { name: 'phone', type: 'tel', autocomplete: 'tel', required: true }),
        field('Message', { name: 'message', rows: 5, maxlength: 2000, value: opening, required: true }),
        el('input', { class: 'hidden', name: 'hp_field', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' }),
    ],
    async submit(values) {
        await api('messages', { method: 'POST', body: values });
        const thanks = el('p', { class: 'order-number', tabindex: '-1' }, `Thank you, ${values.name}.`);
        hello.replaceChildren(logo(), thanks, el('p', {}, `Your message is with us. We’ll reach you on ${values.phone}.`));
        thanks.focus();
    },
}));

/* Founder photo is wiped in once, when it scrolls into view */
const photo = $('.photo');
if (!still && 'IntersectionObserver' in window) {
    photo.classList.add('will-wipe');
    // Watch the figure: a fully clipped element never counts as visible
    new IntersectionObserver((entries, io) => {
        if (!entries.some(e => e.isIntersecting)) return;
        photo.classList.add('is-wiped');
        io.disconnect();
    }, { threshold: .25 }).observe(photo.parentElement);
}

/* The current section in the nav */
const menu = $('#menu');
if ('IntersectionObserver' in window) {
    const spy = new IntersectionObserver(entries => entries.forEach(e => {
        if (!e.isIntersecting) return;
        $$('a', menu).forEach(a => {
            if (a.hash === '#' + e.target.id) a.setAttribute('aria-current', 'true');
            else a.removeAttribute('aria-current');
        });
    }), { rootMargin: '-45% 0px -50%' });
    $$('main > section').forEach(s => spy.observe(s));
}
