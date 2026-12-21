import { $, $$, api, el, openDialog, still } from './ui.js';
import { FIELDS, buyButton, loadProducts, picture, price, promoLink, promoReach } from './shop.js';

const grid = $('.grid');
const status = $('.shelf-status');
const search = $('#search');
const detail = $('#detail');
const params = new URLSearchParams(location.search);
let products = [];
let category = FIELDS[params.get('category')] ? params.get('category') : 'all';

function card(p) {
    const node = el('li', { class: `card field-${FIELDS[p.category]}` },
        el('a', { class: 'card-main', href: `?item=${p.slug}`, onclick: e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openItem(p); } },
            el('div', { class: 'card-field' }, picture(p), p.was && el('span', { class: 'off' }, `${Math.round(100 - p.price / p.was * 100)}% off`)),
            el('h2', {}, p.name), p.size && el('p', { class: 'size' }, p.size)),
        el('div', { class: 'card-buy' }, price(p), buyButton(p, 'Add')),
        p.stock > 0 && p.stock <= 5 && el('p', { class: 'few' }, `Only ${p.stock} left`));
    node.style.viewTransitionName = `card-${p.slug}`;
    return node;
}

function draw({ animate = true } = {}) {
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const found = products.filter(p => (category === 'all' || p.category === category)
        && words.every(w => `${p.name} ${p.description} ${p.size}`.toLowerCase().includes(w)));
    const update = () => {
        $$('.chips button').forEach(b => b.setAttribute('aria-pressed', b.value === category));
        grid.replaceChildren(...found.map(card));
        status.replaceChildren(...found.length ? [] : ['Nothing matches that. ', el('button', { class: 'text-link', type: 'button', onclick: () => { search.value = ''; category = 'all'; draw(); } }, 'Show everything')]);
    };
    // Cards slide to their new places where the browser supports it
    if (animate && !still && document.startViewTransition) document.startViewTransition(update); else update();
}

function openItem(p) {
    detail.className = `detail field-${FIELDS[p.category]}`;
    detail.replaceChildren(
        el('button', { class: 'close', type: 'button', 'aria-label': 'Close', onclick: () => detail.close() }, '×'),
        el('div', { class: 'detail-field' }, picture(p)),
        el('div', { class: 'detail-copy' },
            el('h2', {}, p.name), p.size && el('p', { class: 'size' }, p.size),
            el('p', {}, p.description), price(p),
            p.stock > 0 && p.stock <= 5 && el('p', { class: 'few' }, `Only ${p.stock} left`),
            buyButton(p)));
    history.replaceState(null, '', `?item=${p.slug}`);
    openDialog(detail);
}
detail.addEventListener('close', () => history.replaceState(null, '', location.pathname));

async function start() {
    status.textContent = '';
    try {
        products = await loadProducts();
    } catch (err) {
        grid.replaceChildren();
        return status.replaceChildren(`${err.message} `, el('button', { class: 'text-link', type: 'button', onclick: start }, 'Try again'));
    }
    draw({ animate: false });
    const item = products.find(p => p.slug === params.get('item'));
    if (item) openItem(item);
}

$$('.chips button').forEach(b => b.addEventListener('click', () => { category = b.value; draw(); }));
search.addEventListener('input', () => draw({ animate: false }));
start();

// The strongest live promo runs across the top of the shelf
api('promos').then(([promo]) => {
    if (!promo) return;
    const strip = $('.strip');
    const deal = promo.percent_off === null ? promo.body : `${promoReach(promo)}, ${promo.percent_off}% off.`;
    strip.append(el('strong', {}, promo.title), ` ${deal} `);
    if (promo.slug) strip.append(el('a', { href: promoLink(promo) }, 'See it'));
    strip.hidden = false;
}).catch(() => { /* the shelf works without it */ });
