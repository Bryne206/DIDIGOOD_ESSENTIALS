/* Basket, sign-in, checkout, menu and footer: everything the shop pages share */
import { $, $$, api, closeButton, el, field, form, logo, money, openDialog, passwordForm, still } from './ui.js';
import './app.js';

/* Products */

let request;
/** The products on sale. Every caller on a page shares one request. */
export function loadProducts({ fresh = false } = {}) {
    if (fresh || !request) {
        request = api(fresh ? `products?at=${Date.now()}` : 'products');
        request.catch(() => { request = null; });
    }
    return request;
}

export const CATEGORIES = { cleaners: 'Cleaners', soaps: 'Soaps and laundry', tools: 'Tools' };
export const FIELDS = { cleaners: 'blue', soaps: 'mint', tools: 'yellow' };

export const price = p => el('p', { class: 'price' },
    p.price === null ? 'Ask for a price' : money(p.price),
    p.was && [' ', el('s', { 'aria-label': `was ${money(p.was)}` }, money(p.was))]);

export const picture = p => p.image
    ? el('img', { src: p.image, alt: '', loading: 'lazy' })
    : el('img', { class: 'no-photo', src: 'assets/images/drop.webp', alt: '' });

/** A product in a grid. open(product) runs on a plain click; otherwise the link leads to the product page. */
export function card(p, open) {
    const few = p.stock > 0 && p.stock <= 5;
    return el('li', { class: `card field-${FIELDS[p.category]}` },
        el('a', { class: 'card-main', href: `products.html?item=${p.slug}`, onclick: e => { if (!open || e.metaKey || e.ctrlKey) return; e.preventDefault(); open(p); } },
            el('div', { class: 'card-field' }, picture(p), p.was && el('span', { class: 'off' }, `${Math.round(100 - p.price / p.was * 100)}% off`)),
            el('h3', {}, p.name),
            el('p', { class: few ? 'meta few' : 'meta' }, few ? `Only ${p.stock} left` : p.size || CATEGORIES[p.category])),
        el('div', { class: 'card-buy' }, price(p), buyButton(p, 'Add')));
}

/** The right button for a product: add it, ask about it, or sold out. */
export function buyButton(p, label = 'Add to basket') {
    if (p.price === null) return el('a', { class: 'btn btn-small btn-line', href: `index.html?ask=${encodeURIComponent(p.name)}#hello`, 'aria-label': `Ask about ${p.name}` }, 'Ask us');
    if (p.stock === 0) return el('button', { class: 'btn btn-small', type: 'button', disabled: true }, 'Sold out');
    return el('button', { class: 'btn btn-small', type: 'button', 'aria-label': `${label}: ${p.name}`, onclick: () => addToBasket(p.slug) }, label);
}

/* Basket: { slug: quantity }, kept in this browser */

const KEY = 'didigood-basket';
let basket = {};
try {
    for (const [slug, qty] of Object.entries(JSON.parse(localStorage.getItem(KEY)) ?? {})) {
        if (Number.isInteger(qty) && qty > 0) basket[slug] = Math.min(99, qty);
    }
} catch { /* unreadable or blocked storage: start empty */ }

const drawer = el('dialog', { class: 'drawer', 'aria-label': 'Your basket' });
document.body.append(drawer);

function saveBasket() {
    try { localStorage.setItem(KEY, JSON.stringify(basket)); } catch { /* the basket still works until the page closes */ }
    const count = Object.values(basket).reduce((a, b) => a + b, 0);
    $$('.basket-count').forEach(n => { n.textContent = count || ''; });
    $$('.basket-button').forEach(b => b.setAttribute('aria-label', count ? `Basket, ${count} ${count === 1 ? 'item' : 'items'}` : 'Basket, empty'));
}

function setQuantity(slug, qty) {
    if (qty > 0) basket[slug] = Math.min(99, qty); else delete basket[slug];
    saveBasket();
}

export function addToBasket(slug) {
    setQuantity(slug, (basket[slug] ?? 0) + 1);
    if (!still) $$('.basket-count').forEach(n => n.animate({ transform: ['scale(1)', 'scale(1.5)', 'scale(1)'] }, 350));
    openBasket();
}

export function openBasket() {
    $$('dialog[open]').forEach(d => d !== drawer && d.close());
    openDialog(drawer);
    showItems();
}

function show(title, ...content) {
    drawer.replaceChildren(
        el('div', { class: 'drawer-head' },
            el('h2', { tabindex: '-1' }, title),
            closeButton(drawer)),
        el('div', { class: 'drawer-body' }, ...content));
    drawer.scrollTop = 0;
}

async function showItems(notice) {
    let products;
    try {
        if (!drawer.childElementCount) show('Your basket', el('p', {}, 'Loading…'));
        products = await loadProducts();
    } catch (err) {
        return show('Your basket', el('p', {}, err.message), el('button', { class: 'btn', type: 'button', onclick: () => showItems() }, 'Try again'));
    }
    const lines = products.filter(p => basket[p.slug] && p.price !== null).map(p => ({ ...p, qty: basket[p.slug] }));
    // Drop anything that has left the shop since it was added
    for (const slug of Object.keys(basket)) if (!lines.some(l => l.slug === slug)) setQuantity(slug, 0);

    if (!lines.length) {
        return show('Your basket',
            el('div', { class: 'empty' }, el('img', { src: 'assets/images/drop.webp', alt: '', width: 48, height: 72 }),
                el('p', {}, 'Nothing in here yet.'),
                el('a', { class: 'btn', href: 'products.html', onclick: () => drawer.close() }, 'Browse the shelf')));
    }

    const total = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
    const short = lines.filter(l => l.stock !== null && l.qty > l.stock);
    const step = (l, by) => {
        setQuantity(l.slug, l.qty + by);
        showItems().then(() => $(`[data-step="${l.slug}${by}"]`, drawer)?.focus() ?? $('h2', drawer).focus());
    };
    show('Your basket',
        notice && el('p', { class: 'form-error', role: 'alert' }, notice),
        el('ul', { class: 'lines' }, lines.map(l => el('li', { class: `field-${FIELDS[l.category]}` },
            el('div', { class: 'thumb' }, picture(l)),
            el('div', {},
                el('h3', {}, l.name),
                price(l),
                short.includes(l) && el('p', { class: 'form-error' }, l.stock ? `Only ${l.stock} left` : 'Sold out')),
            el('div', { class: 'stepper' },
                el('button', { type: 'button', 'data-step': `${l.slug}-1`, 'aria-label': `One less ${l.name}`, onclick: () => step(l, -1) }, '−'),
                el('span', {}, l.qty),
                el('button', { type: 'button', 'data-step': `${l.slug}1`, 'aria-label': `One more ${l.name}`, disabled: l.qty >= Math.min(99, l.stock ?? 99), onclick: () => step(l, 1) }, '+'))))),
        el('p', { class: 'total' }, el('span', {}, 'Total'), el('strong', {}, money(total))),
        el('button', { class: 'btn btn-wide', type: 'button', disabled: short.length > 0, onclick: () => checkOut(lines, total) }, 'Check out'));
}

/* Accounts */

let user; // undefined until asked
export async function currentUser() {
    if (user === undefined) user = (await api('session')).user;
    return user;
}

/** Sign in, create an account, and replace a temporary password. Calls done(user) at the end. */
export function signInPanel(done, { intro } = {}) {
    const panel = el('div', { class: 'panel' });
    const finish = signedIn => { user = signedIn; done(user); };
    const views = {
        signIn: () => [
            form({
                action: 'Sign in',
                children: [
                    field('Phone number', { name: 'login', type: 'tel', autocomplete: 'username', required: true }),
                    field('Password', { name: 'password', type: 'password', autocomplete: 'current-password', required: true }),
                ],
                async submit(values) {
                    const { user: found } = await api('session', { method: 'POST', body: values });
                    if (!found.mustChange) return finish(found);
                    panel.replaceChildren(logo(), passwordForm({ current: values.password, done: finish, intro: 'You signed in with a temporary password. Choose your own to carry on.' }));
                },
            }),
            el('p', { class: 'aside' }, 'Forgot your password? ', el('a', { href: 'index.html?ask=password#hello' }, 'Send us a message'), ' and we’ll give you a new one.'),
        ],
        signUp: () => [
            form({
                action: 'Create account',
                children: [
                    field('Your name', { name: 'name', autocomplete: 'name', maxlength: 80, required: true }),
                    field('Phone number', { name: 'phone', type: 'tel', autocomplete: 'tel', required: true }, 'We call this number about your orders. It’s also how you sign in.'),
                    field('Password', { name: 'password', type: 'password', autocomplete: 'new-password', minlength: 8, required: true }, '8 characters or more'),
                ],
                submit: async values => finish((await api('account', { method: 'POST', body: values })).user),
            }),
        ],
    };
    const go = view => {
        const tab = (name, label) => el('button', { type: 'button', 'aria-pressed': String(view === name), onclick: () => go(name) }, label);
        panel.replaceChildren(logo(), ...(intro ? [el('p', {}, intro)] : []), el('div', { class: 'switch' }, tab('signIn', 'Sign in'), tab('signUp', 'New here')), ...views[view]());
    };
    go('signIn');
    return panel;
}

/* Checkout */

async function checkOut(lines, total) {
    let me;
    try { me = await currentUser(); } catch (err) { return showItems(err.message); }
    const back = el('button', { class: 'text-link', type: 'button', onclick: () => showItems() }, '← Back to basket');
    if (!me || me.mustChange) {
        user = undefined;
        return show('Almost yours', back, signInPanel(() => checkOut(lines, total), { intro: 'Sign in or create an account to finish your order.' }));
    }
    const requestId = crypto.randomUUID(); // the same for every retry, so an order can't be placed twice
    show('Where should it go?', back, el('div', { class: 'panel' }, logo(), form({
        action: `Place order, ${money(total)}`,
        children: [
            el('p', {}, `Ordering as ${me.name}. No payment now: we’ll call you to agree delivery and payment.`),
            field('Phone number', { name: 'phone', type: 'tel', autocomplete: 'tel', value: me.phone, required: true }),
            field('Delivery address', { name: 'address', rows: 3, maxlength: 300, autocomplete: 'street-address', value: me.address, required: true }, 'Area, street or a landmark near you'),
            field('Anything else? (optional)', { name: 'note', rows: 2, maxlength: 500 }),
        ],
        async submit(values) {
            let order;
            try {
                order = await api('orders', { method: 'POST', body: { ...values, requestId, total, items: lines.map(({ slug, qty }) => ({ slug, qty })) } });
            } catch (err) {
                if (err.status === 401) { user = null; return checkOut(lines, total); }
                if (err.status !== 409) throw err;
                await loadProducts({ fresh: true }).catch(() => {});
                return showItems(err.message);
            }
            user = { ...me, phone: values.phone, address: values.address };
            basket = {};
            saveBasket();
            loadProducts({ fresh: true }).catch(() => {});
            show('Order placed', el('div', { class: 'panel' }, logo(),
                el('p', { class: 'order-number' }, `Order ${order.id}`),
                el('p', {}, `Thank you, ${me.name}. Your total is ${money(order.total)}. We’ll call ${values.phone} to agree delivery and payment.`),
                el('a', { class: 'btn', href: 'account.html' }, 'See your orders')));
            $('h2', drawer).focus();
        },
    })));
}

/* Promos */

export const promoReach = p => p.percent_off === null ? '' : p.product ?? { cleaners: 'All cleaners', soaps: 'All soaps and laundry', tools: 'All tools' }[p.category] ?? 'Everything on the shelf';
export const promoLink = p => p.slug ? `products.html?item=${p.slug}` : p.category ? `products.html?category=${p.category}` : 'products.html';

/* Menu and basket button */

saveBasket();
addEventListener('storage', e => {
    if (e.key !== KEY) return;
    try { basket = JSON.parse(e.newValue) ?? {}; } catch { return; }
    saveBasket();
});
$$('.basket-button').forEach(b => b.addEventListener('click', openBasket));

const button = $('.menu-button');
const menu = $('#menu');
const setMenu = open => {
    menu.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', open);
    button.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
};
button.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !menu.classList.contains('is-open')) return;
    setMenu(false);
    button.focus();
});

/* Footer logo: every press blows a bubble, and five in a row open the team door.
   This only hides the door. The server checks who may use the dashboard. */
const footerLogo = $('.footer-logo');
let presses = [];
footerLogo.addEventListener('click', () => {
    if (!still) {
        const bubble = el('span', { class: 'bubble' });
        bubble.style.left = `${8 + Math.random() * 30}%`;
        footerLogo.append(bubble);
        bubble.animate({ transform: ['translateY(0) scale(.3)', `translate(${Math.random() * 40 - 20}px, -110px) scale(1.2)`], opacity: [1, 0] }, { duration: 1100, easing: 'ease-out' }).onfinish = () => bubble.remove();
    }
    presses = [...presses.filter(t => Date.now() - t < 3000), Date.now()];
    if (presses.length < 5) return;
    presses = [];
    try { sessionStorage.setItem('didigood-door', 'open'); } catch { /* the dashboard then sends them back here */ }
    location.href = 'admin.html';
});
