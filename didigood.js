import { $, $$, api, day, el, field, form, logo, still } from './ui.js';
import { addToBasket, card, loadProducts, price, promoLink, promoReach } from './shop.js';
import { launch, launching } from './launch.js';
import { makeSuds, squeegee } from './suds.js';

/* Suds: cover the hero in foam, then clean it off with one squeegee stroke.
   When the installed app opens, its launch screen does this for the whole window instead. */
const foam = $('.foam');

function runFoam() {
    const w = foam.width = foam.clientWidth;
    const h = foam.height = foam.clientHeight;
    const ctx = foam.getContext('2d');
    if (!w || !ctx) return foam.classList.add('is-done');
    ctx.drawImage(makeSuds(w, h), 0, 0);
    foam.classList.add('is-ready');
    squeegee(foam, { delay: 250 }).then(() => foam.classList.add('is-done'));
}
if (launching) {
    foam.classList.add('is-done');
    launch([...$$('.bottle img').map(img => img.decode()), document.fonts.ready, loadProducts()]);
} else if (still) foam.classList.add('is-done');
else runFoam();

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
