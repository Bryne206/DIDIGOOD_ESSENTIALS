import { $, $$, api, closeButton, day, el, field, form, icon, logo, money, openDialog, passwordForm, useDeskKey } from './ui.js';
import { bars, columns } from './charts.js';

const app = $('#app');
const dialog = $('#dialog');
const ask = $('#ask');
const CATEGORIES = { cleaners: 'Cleaners', soaps: 'Soaps and laundry', tools: 'Tools' };
const STATUS = { new: 'New', confirmed: 'Confirmed', delivered: 'Delivered', cancelled: 'Cancelled' };
const LOW = 5;

let me;
let data = { orders: [], messages: [], products: [], promos: [], people: [], activity: [], analytics: null };
let view = 'overview';
let orderFilter = 'open';
let productFilter = 'all';
let productSearch = '';
let range = 'month';
let timer;

const VIEWS = {
    overview: { name: 'Overview', icon: 'grid', draw: drawOverview },
    orders: { name: 'Orders', icon: 'orders', draw: drawOrders, count: () => data.orders.filter(o => o.status === 'new').length },
    products: { name: 'Products', icon: 'products', draw: drawProducts },
    messages: { name: 'Messages', icon: 'messages', draw: drawMessages, count: () => data.messages.filter(m => m.status === 'new').length },
    promos: { name: 'Promos', icon: 'promos', draw: drawPromos },
    staff: { name: 'Staff', icon: 'staff', draw: drawStaff, admin: true },
    customers: { name: 'Customers', icon: 'customers', draw: drawCustomers, admin: true },
    security: { name: 'Security', icon: 'lock', draw: drawSecurity },
};

/* Signing in */

const backToWebsite = () => el('a', { class: 'btn btn-small btn-line back', href: 'index.html', onclick: e => { e.preventDefault(); leave(); } }, icon('left'), 'Back to website');

function gate(content) {
    clearInterval(timer);
    dialog.close();
    ask.close();
    app.className = 'gate';
    app.replaceChildren(el('main', { class: 'panel' }, logo(), ...content));
}

function askToSignIn() {
    gate([
        el('h1', {}, 'Team sign in'),
        form({
            action: 'Sign in',
            children: [
                field('Username', { name: 'login', autocomplete: 'username', autocapitalize: 'none', required: true }),
                field('Password', { name: 'password', type: 'password', autocomplete: 'current-password', required: true }),
            ],
            async submit(values) {
                const res = await api('session', { method: 'POST', body: { ...values, team: true } });
                if (res.twofa) return askForCode(values);
                enter(res.user, values.password);
            },
        }),
        el('p', { class: 'aside' }, 'Forgot your password? Ask the admin to reset it.'),
        backToWebsite(),
    ]);
}

/** Second step: the code from the authenticator app, or a recovery code if the phone is lost. */
function askForCode(credentials) {
    gate([
        el('h1', {}, 'Two-step sign in'),
        form({
            action: 'Sign in',
            children: [
                el('p', {}, 'Enter the 6-digit code from your authenticator app.'),
                field('Code', { name: 'code', autocomplete: 'one-time-code', autocapitalize: 'none', autofocus: true, required: true }),
            ],
            async submit(values) {
                const { user } = await api('session', { method: 'POST', body: { ...credentials, team: true, code: values.code.trim() } });
                enter(user, credentials.password);
            },
        }),
        el('details', { class: 'aside' }, el('summary', {}, 'Lost your phone?'),
            el('p', {}, 'Type one of your recovery codes in the box above instead of a 6-digit code. Each one works once.')),
        backToWebsite(),
    ]);
}

/** Keeps who is signed in, and the key the server wants from this page. A new sign-in or password brings a new key. */
function remember(user) {
    me = user;
    useDeskKey(user.key);
}

async function enter(user, typed) {
    remember(user);
    if (user.mustChange) {
        return gate([el('h1', {}, `Welcome, ${user.name.split(' ')[0]}`), passwordForm({ current: typed, least: 10, done: enter, intro: 'Your password is temporary. Choose your own to open the dashboard.' })]);
    }
    drawFrame();
    await refresh();
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden && !dialog.open && !ask.open) refresh({ quiet: true }); }, 30000);
}

/* Frame and data */

function drawFrame() {
    const toggle = el('button', { class: 'round side-toggle', type: 'button', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'side-menu', onclick: () => openMenu(toggle.getAttribute('aria-expanded') === 'false') }, icon('menu'));
    app.className = 'frame';
    app.replaceChildren(
        el('aside', { class: 'side' },
            logo(), backToWebsite(), toggle,
            el('div', { id: 'side-menu' },
                el('nav', { 'aria-label': 'Dashboard' }, Object.entries(VIEWS).filter(([, v]) => !v.admin || me.role === 'admin').map(([key, v]) =>
                    el('button', { type: 'button', 'data-view': key, onclick: () => go(key) }, icon(v.icon), v.name, el('span', { class: 'count' })))),
                el('div', { class: 'who' }, el('p', {}, me.name), el('button', { class: 'text-link', type: 'button', onclick: leave }, 'Sign out')))),
        el('main', { class: 'view' }, el('p', {}, 'Loading…')));
}

/** On a phone the sections sit behind a menu button. */
function openMenu(open) {
    $('.side').classList.toggle('is-open', open);
    $('.side-toggle').setAttribute('aria-expanded', open);
}

async function leave() {
    await api('session', { method: 'DELETE' }).catch(() => {});
    location.href = 'index.html';
}

function go(key) {
    view = key;
    openMenu(false);
    say('');
    draw();
    scrollTo(0, 0);
}

function draw() {
    $$('[data-view]').forEach(b => {
        const count = VIEWS[b.dataset.view].count?.() ?? 0;
        b.toggleAttribute('aria-current', b.dataset.view === view);
        $('.count', b).textContent = count || '';
    });
    const waiting = VIEWS.orders.count() + VIEWS.messages.count();
    document.title = `${waiting ? `(${waiting}) ` : ''}Dashboard | Didi Good Essentials`;
    $('.view').replaceChildren(...VIEWS[view].draw());
}

let hush;
/** A short message at the foot of the screen. Good news leaves by itself, a problem stays. */
function say(message, bad = false) {
    const notice = $('.notice');
    clearTimeout(hush);
    notice.textContent = message;
    notice.classList.toggle('is-bad', bad);
    if (message && !bad) hush = setTimeout(() => say(''), 5000);
}

let loads = 0;
async function refresh({ quiet = false } = {}) {
    const load = ++loads;
    try {
        const names = ['orders', 'messages', 'products', 'promos', 'analytics', ...(me.role === 'admin' ? ['people', 'activity'] : [])];
        const paths = { products: 'products?all=1', promos: 'promos?all=1', analytics: `analytics?range=${range}` };
        const lists = await Promise.all(names.map(n => api(paths[n] ?? n)));
        if (load !== loads) return; // a newer refresh is on its way
        const next = { ...data, ...Object.fromEntries(names.map((n, i) => [n, lists[i]])) };
        const changed = JSON.stringify(next) !== JSON.stringify(data);
        data = next;
        // Leave the page alone while someone is typing in it, or when nothing is new
        if (!quiet || (changed && !document.activeElement?.matches('input, select, textarea'))) draw();
        if (quiet && $('.notice.is-bad')) say('');
    } catch (err) {
        if (err.status === 401) return askToSignIn();
        say(err.message, true);
        // The graphs still show the old time range, so the buttons go back to it
        if (load === loads && data.analytics && data.analytics.range !== range) {
            range = data.analytics.range;
            if (view === 'overview') draw();
        }
    }
}

/** Saves a change, then shows the fresh data. Reports a failure in the notice. */
async function save(path, options, message) {
    say('');
    try {
        await api(path, options);
        if (message) say(message);
    } catch (err) {
        if (err.status === 401) return askToSignIn();
        say(err.message, true);
    }
    await refresh();
}

const button = (label, onclick, kind = 'btn-line') => el('button', { class: `btn btn-small ${kind}`, type: 'button', onclick }, label);
const heading = (title, ...actions) => el('header', { class: 'view-head' }, el('h1', {}, title), el('div', { class: 'actions' }, actions));
const add = (label, onclick) => el('button', { class: 'btn btn-small', type: 'button', onclick }, icon('plus'), label);
/** Downloads a whole list as an Excel file, whatever is filtered on screen. Only the admin gets the button. */
const exporter = list => me.role === 'admin' && el('button', { class: 'btn btn-small btn-line', type: 'button', async onclick(e) {
    const pressed = e.currentTarget;
    pressed.disabled = true;
    say('');
    try {
        const { blob, name } = await api(`export?list=${list}`, { file: true });
        const href = URL.createObjectURL(blob);
        el('a', { href, download: name }).click();
        setTimeout(() => URL.revokeObjectURL(href), 60000);
        say(`All ${list} are in ${name}.`);
    } catch (err) {
        if (err.status === 401) return askToSignIn();
        say(err.message, true);
    }
    pressed.disabled = false;
} }, icon('download'), 'Export');
const nothing = message => el('p', { class: 'nothing' }, message);
const tag = (kind, label) => el('span', { class: `tag tag-${kind}` }, label);

/** One line of a list. Pressing it opens the details. */
const row = ({ thumb, title, flag, sub, middle, value, state, open }) => el('li', {}, el('button', { class: 'row', type: 'button', onclick: open },
    thumb && el('span', { class: 'thumb' }, el('img', { src: thumb, alt: '' })),
    el('span', { class: 'row-main' }, el('span', { class: 'row-title' }, title, flag), sub && el('span', { class: 'row-sub' }, sub)),
    middle !== undefined && el('span', { class: 'row-middle' }, middle),
    value !== undefined && el('span', { class: 'row-value' }, value),
    el('span', { class: 'row-state' }, state)));

/** A list with column names, or a sentence when there's nothing to list. */
const list = (columns, rows, empty) => rows.length
    ? el('div', { class: `list${columns.length === 4 ? '' : ' list-short'}` }, el('div', { class: 'row row-names', 'aria-hidden': 'true' }, columns.map(name => el('span', {}, name))), el('ul', {}, rows))
    : nothing(empty);

const chips = (label, options, chosen, choose) => el('div', { class: 'chips', role: 'group', 'aria-label': label }, Object.entries(options).map(([key, name]) =>
    el('button', { type: 'button', 'aria-pressed': String(key === chosen), onclick: () => choose(key) }, name)));

/** Details and forms slide in from the right. */
function details(title, ...content) {
    dialog.replaceChildren(
        el('div', { class: 'drawer-head' }, el('h2', {}, title), closeButton(dialog)),
        el('div', { class: 'drawer-body stack' }, ...content.filter(Boolean)));
    dialog.scrollTop = 0;
    openDialog(dialog);
}

/** Closes the details, then runs something that changes the data. */
const finish = run => () => { dialog.close(); run(); };

/** Asks before anything that can't be taken back or that locks someone out. */
function confirmFirst(title, detail, action, run) {
    ask.replaceChildren(el('h2', {}, title), el('p', {}, detail), el('div', { class: 'actions' },
        button(action, () => { ask.close(); dialog.close(); run(); }, ''), button('Go back', () => ask.close())));
    openDialog(ask);
}

function contact(phone, message) {
    const digits = phone.replace(/^0(?=\d{9}$)/, '233').replace(/^\+/, '');
    return [
        el('a', { class: 'btn btn-small btn-line', href: `tel:${phone}` }, `Call ${phone}`),
        el('a', { class: 'btn btn-small btn-line', href: `https://wa.me/${digits}?text=${encodeURIComponent(message)}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
    ];
}

const when = value => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* Overview */

const isLow = p => p.active && p.stock !== null && p.stock <= LOW;

function drawOverview() {
    const month = new Date().toISOString().slice(0, 7);
    const sold = data.orders.filter(o => o.status === 'delivered' && o.created_at.startsWith(month)).reduce((sum, o) => sum + o.total, 0);
    const low = data.products.filter(isLow);
    const unsure = data.products.filter(p => p.needs_review).length;
    const figure = (label, value, open) => el('button', { type: 'button', onclick: open }, el('span', {}, label), el('strong', {}, value));
    return [
        heading('Overview'),
        el('div', { class: 'figures' },
            figure('New orders', VIEWS.orders.count(), () => { orderFilter = 'new'; go('orders'); }),
            figure('New messages', VIEWS.messages.count(), () => go('messages')),
            figure('Running low', low.length, () => { productFilter = 'low'; go('products'); }),
            figure('Delivered this month', money(sold), () => { orderFilter = 'delivered'; go('orders'); })),
        unsure > 0 && el('p', { class: 'hint' }, `${unsure} ${unsure === 1 ? 'product has' : 'products have'} an estimated price.`,
            el('button', { class: 'text-link', type: 'button', onclick: () => { productFilter = 'review'; go('products'); } }, 'Review prices')),
        data.analytics && analytics(data.analytics),
    ].filter(Boolean);
}

/* Analytics */

// every, everyOnPhone: how many bars share one date under the graph
const RANGES = {
    week: { name: '7 days', last: 'last 7 days', before: 'the 7 days before', step: 'Day', every: 1, everyOnPhone: 1 },
    month: { name: '30 days', last: 'last 30 days', before: 'the 30 days before', step: 'Day', every: 4, everyOnPhone: 8 },
    quarter: { name: '13 weeks', last: 'last 13 weeks', before: 'the 13 weeks before', step: 'Week', every: 2, everyOnPhone: 4 },
    year: { name: '12 months', last: 'last 12 months', before: 'the 12 months before', step: 'Month', every: 1, everyOnPhone: 3 },
};
const ordersText = n => `${n} ${n === 1 ? 'order' : 'orders'}`;

/** Dates arrive as 2026-12-24 and are read as UTC, so they never slip a day on a device set to another time zone. */
function stepName(start, kind, { long = false } = {}) {
    const write = (date, options) => date.toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
    const date = new Date(start);
    if (kind === 'year') return write(date, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
    if (kind === 'quarter' && long) {
        const end = new Date(date.getTime() + 6 * 24 * 60 * 60 * 1000);
        return `${write(date, { day: 'numeric', month: 'short' })} to ${write(end, { day: 'numeric', month: 'short' })}`;
    }
    return write(date, { ...(long && { weekday: 'short' }), day: 'numeric', month: 'short' });
}

const salesChart = a => a.sales === 0
    ? nothing(`No sales in the ${RANGES[a.range].last}. The graph fills in as orders arrive.`)
    : columns({
        name: `Sales, ${RANGES[a.range].last}`, show: money, unit: 100, every: RANGES[a.range].every, everyOnPhone: RANGES[a.range].everyOnPhone,
        points: a.steps.map(s => ({ label: stepName(s.start, a.range), title: stepName(s.start, a.range, { long: true }), value: s.sales, detail: ordersText(s.orders) })),
    });

function compared(now, before, period) {
    if (!before) return now ? `None in ${period}` : '';
    const percent = Math.round((now - before) / before * 100);
    return percent === 0 ? `Same as ${period}` : `${Math.abs(percent).toLocaleString('en-GB')}% ${percent > 0 ? 'more' : 'less'} than ${period}`;
}

function analytics(a) {
    const { last, before, step } = RANGES[a.range];
    const average = a.orders ? a.sales / a.orders : 0;
    const averageBefore = a.orders_before ? a.sales_before / a.orders_before : 0;
    const figure = (label, value, note) => el('div', {}, el('span', {}, label), el('strong', {}, value), el('small', {}, note));
    const part = (title, ...content) => el('section', {}, el('h3', {}, title), ...content);
    const statuses = Object.entries(STATUS).map(([key, name]) => ({ name, value: a.statuses[key] ?? 0, text: String(a.statuses[key] ?? 0) }));
    return el('section', { class: 'analytics' },
        el('div', { class: 'part-head' }, el('h2', {}, 'Analytics'),
            chips('Time range', Object.fromEntries(Object.entries(RANGES).map(([key, r]) => [key, r.name])), range, key => {
                range = key;
                draw();
                $('.analytics').classList.add('is-waiting');
                refresh().finally(() => $('.analytics')?.classList.remove('is-waiting'));
            })),
        el('div', { class: 'figures' },
            figure('Sales', money(a.sales), compared(a.sales, a.sales_before, before)),
            figure('Orders', a.orders, compared(a.orders, a.orders_before, before)),
            figure('Average order', a.orders ? money(average) : 'None yet', a.orders ? compared(average, averageBefore, before) : ''),
            figure('New customers', a.customers, compared(a.customers, a.customers_before, before))),
        part(`Sales, ${last}`, salesChart(a),
            a.sales > 0 && el('details', { class: 'numbers' }, el('summary', {}, 'Show the numbers'),
                el('table', {},
                    el('thead', {}, el('tr', {}, [step, 'Orders', 'Sales'].map(name => el('th', { scope: 'col' }, name)))),
                    el('tbody', {}, a.steps.map(s => el('tr', {}, el('th', { scope: 'row' }, stepName(s.start, a.range, { long: true })), el('td', {}, s.orders), el('td', {}, money(s.sales)))).reverse())))),
        el('div', { class: 'halves' },
            part('Best sellers', a.products.length
                ? bars(a.products.map(p => ({ name: p.name, note: `${p.qty} sold`, value: p.sales, text: money(p.sales) })))
                : nothing('Nothing sold in this time.')),
            part('Order status', statuses.some(s => s.value) ? bars(statuses) : nothing('No orders in this time.'))),
        el('p', { class: 'intro' }, 'Sales count every order on the day it was placed, delivered or not. Cancelled orders are left out.'));
}

/* Orders */

const orderList = (orders, empty) => list(['Customer', 'Items', 'Total', 'Status'], orders.map(o => {
    const pieces = o.items.reduce((sum, i) => sum + i.qty, 0);
    return row({
        title: o.customer_name, sub: `Order ${o.id}, ${when(o.created_at)}`, middle: `${pieces} ${pieces === 1 ? 'item' : 'items'}`,
        value: money(o.total), state: tag(o.status, STATUS[o.status]), open: () => showOrder(o),
    });
}), empty);

function showOrder(o) {
    const move = (status, label, kind) => button(label, finish(() => save(`orders?id=${o.id}`, { method: 'PATCH', body: { status } }, `Order ${o.id} is now ${STATUS[status].toLowerCase()}.`)), kind);
    const cancel = button('Cancel order', () => confirmFirst(`Cancel order ${o.id}?`, 'The items go back into stock. The customer sees it as cancelled.', 'Cancel order',
        () => save(`orders?id=${o.id}`, { method: 'PATCH', body: { status: 'cancelled' } }, `Order ${o.id} is cancelled.`)));
    const actions = {
        new: [move('confirmed', 'Confirm order', ''), cancel],
        confirmed: [move('delivered', 'Mark delivered', ''), cancel],
        delivered: [move('confirmed', 'Not delivered yet')],
        cancelled: [move('new', 'Reopen order')],
    }[o.status];
    details(`Order ${o.id}`,
        el('p', { class: 'state' }, tag(o.status, STATUS[o.status]), el('time', { datetime: o.created_at }, when(o.created_at))),
        el('ul', { class: 'sums' }, o.items.map(i => el('li', {}, el('span', {}, `${i.qty} × ${i.name}`), el('span', {}, money(i.price * i.qty)))),
            el('li', { class: 'sum' }, el('span', {}, 'Total'), el('span', {}, money(o.total)))),
        el('div', {}, el('h3', {}, o.customer_name), el('p', { class: 'keep-lines' }, o.address)),
        o.note && el('div', {}, el('h3', {}, 'Note'), el('p', { class: 'keep-lines' }, o.note)),
        el('div', { class: 'actions' }, contact(o.phone, `Hello ${o.customer_name}, this is Didi Good Essentials about your order ${o.id}.`)),
        el('div', { class: 'actions actions-end' }, actions));
}

function drawOrders() {
    const match = o => orderFilter === 'all' || (orderFilter === 'open' ? ['new', 'confirmed'].includes(o.status) : o.status === orderFilter);
    return [
        heading('Orders', exporter('orders')),
        chips('Show orders', { open: 'Open', ...STATUS, all: 'All' }, orderFilter, key => { orderFilter = key; draw(); }),
        orderList(data.orders.filter(match), data.orders.length ? 'No orders here.' : 'No orders yet. They appear here as soon as a customer checks out.'),
    ];
}

/* Products */

const productList = products => list(['Product', 'Category', 'Price', 'Stock'], products.map(p => row({
    thumb: p.image || 'assets/images/drop.webp', title: p.name, sub: p.size,
    flag: !p.active ? tag('cancelled', 'Hidden') : p.needs_review && tag('new', 'Check price'),
    middle: CATEGORIES[p.category], value: p.price === null ? 'Ask us' : money(p.price),
    state: p.stock === null ? 'Not counted' : p.stock === 0 ? tag('low', 'Sold out') : isLow(p) ? tag('low', `${p.stock} left`) : `${p.stock} in stock`,
    open: () => editProduct(p),
})), 'No products match that.');

function drawProducts() {
    const filters = { all: 'All', ...CATEGORIES, low: 'Running low', ...(data.products.some(p => p.needs_review) && { review: 'Check price' }) };
    if (!filters[productFilter]) productFilter = 'all';
    const shown = () => productList(data.products.filter(p =>
        (productFilter === 'all' || (productFilter === 'low' ? isLow(p) : productFilter === 'review' ? p.needs_review : p.category === productFilter))
        && p.name.toLowerCase().includes(productSearch.trim().toLowerCase())));
    const results = el('div', {}, shown());
    return [
        heading('Products', exporter('products'), add('Add product', () => editProduct())),
        el('div', { class: 'tools' },
            chips('Show products', filters, productFilter, key => { productFilter = key; draw(); }),
            el('label', { class: 'search' }, el('span', { class: 'hidden' }, 'Search products'), icon('search'),
                el('input', { type: 'search', placeholder: 'Search products', value: productSearch, oninput: e => { productSearch = e.target.value; results.replaceChildren(shown()); } }))),
        results,
    ];
}

/** Photos are shrunk in the browser, so a phone picture uploads quickly. */
async function shrink(file) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { throw new Error('That photo couldn’t be opened. Use a JPG, PNG or WebP photo.'); }
    const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    const canvas = el('canvas', { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', .85).split(',')[1];
}

function readPrice(value) {
    const clean = value.trim().replace(/^GH[₵sS]?\s*/i, '').replaceAll(',', '');
    if (!clean) return null;
    if (!/^\d+(\.\d{1,2})?$/.test(clean) || Number(clean) === 0) throw new Error('Write the price like 24.99, or leave it empty.');
    return Math.round(Number(clean) * 100);
}

function readCount(value) {
    const clean = value.trim();
    if (!clean) return null;
    if (!/^\d+$/.test(clean)) throw new Error('Write the stock as a whole number, or leave it empty.');
    return Number(clean);
}

function editProduct(p) {
    const preview = el('img', { class: 'preview', src: p?.image || 'assets/images/drop.webp', alt: '' });
    const editor = form({
        action: p ? 'Save product' : 'Add product',
        children: [
            preview,
            field('Photo', { name: 'photo', type: 'file', accept: 'image/*', onchange: e => {
                const [file] = e.target.files;
                if (file) preview.src = URL.createObjectURL(file);
            } }, 'A photo with the background removed looks best'),
            field('Name', { name: 'name', maxlength: 80, value: p?.name, required: true }),
            field('Description', { name: 'description', rows: 3, maxlength: 600, value: p?.description }),
            el('div', { class: 'pair' },
                field('Category', { name: 'category', options: Object.entries(CATEGORIES), value: p?.category ?? 'cleaners' }),
                field('Size (optional)', { name: 'size', maxlength: 40, value: p?.size })),
            el('div', { class: 'pair' },
                field('Price in GH₵', { name: 'price', inputmode: 'decimal', value: p?.price ? (p.price / 100).toFixed(2) : '' }, 'Empty: customers ask you'),
                field('In stock', { name: 'stock', inputmode: 'numeric', value: p?.stock ?? '' }, 'Empty: not counted')),
            el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'active', checked: p?.active ?? true }), 'Show in the shop'),
        ],
        async submit(values) {
            const body = { name: values.name, description: values.description, category: values.category, size: values.size, price: readPrice(values.price), active: values.active === 'on' };
            // A changed count is sent as the difference, so an order placed meanwhile isn't undone
            const stock = readCount(values.stock);
            const counted = p && p.stock !== null && stock !== null;
            if (!counted) body.stock = stock;
            if (values.photo.size) body.image = (await api('image', { method: 'POST', body: { data: await shrink(values.photo) } })).image;
            await api(p ? `products?id=${p.id}` : 'products', { method: p ? 'PATCH' : 'POST', body });
            if (counted && stock !== p.stock) await api(`products?id=${p.id}`, { method: 'PATCH', body: { adjust: stock - p.stock } });
            dialog.close();
            say(`${values.name} is saved.`);
            await refresh();
        },
    });
    details(p ? p.name : 'New product', editor, p && el('button', { class: 'text-link danger', type: 'button', onclick: () => confirmFirst(`Delete ${p.name}?`, 'It leaves the shop for good. Past orders keep its name and price. To take it off sale for a while, untick “Show in the shop” instead.', 'Delete product',
        () => save(`products?id=${p.id}`, { method: 'DELETE' }, `${p.name} is deleted.`)) }, 'Delete product'));
}

/* Messages */

const messageList = messages => list(['From', 'Received', 'Status'], messages.map(m => row({
    title: m.name, sub: m.body, middle: when(m.created_at),
    state: m.status === 'replied' ? tag('delivered', 'Replied') : tag('new', 'New'), open: () => showMessage(m),
})), 'No messages yet. Anything sent from “Say Hello” lands here.');

function showMessage(m) {
    const replied = m.status === 'replied';
    details(m.name,
        el('p', { class: 'state' }, replied ? tag('delivered', 'Replied') : tag('new', 'New'), el('time', { datetime: m.created_at }, when(m.created_at))),
        el('p', { class: 'keep-lines' }, m.body),
        el('div', { class: 'actions' }, contact(m.phone, `Hello ${m.name}, this is Didi Good Essentials. Thank you for your message.`)),
        el('div', { class: 'actions actions-end' },
            button(replied ? 'Mark as new' : 'Mark replied', finish(() => save(`messages?id=${m.id}`, { method: 'PATCH', body: { status: replied ? 'new' : 'replied' } })), replied ? 'btn-line' : ''),
            button('Delete', () => confirmFirst('Delete this message?', `The message from ${m.name} is removed for good.`, 'Delete message', () => save(`messages?id=${m.id}`, { method: 'DELETE' }, 'Message deleted.')))));
}

function drawMessages() {
    return [heading('Messages', exporter('messages')), messageList(data.messages)];
}

/* Promos */

const reach = p => p.product_id ? data.products.find(x => x.id === p.product_id)?.name ?? 'One product' : p.category ? `All ${CATEGORIES[p.category].toLowerCase()}` : 'The whole shop';

const promoState = p => p.live ? tag('delivered', 'Live') : tag('cancelled', !p.active ? 'Off' : p.starts_on > new Date().toISOString().slice(0, 10) ? 'Starts soon' : 'Ended');

function drawPromos() {
    return [
        heading('Promos', add('Add promo', () => editPromo())),
        el('p', { class: 'intro' }, 'Live promos show on the home page, and a discount changes the shop price by itself.'),
        list(['Promo', 'Dates', 'Discount', 'Status'], data.promos.map(p => row({
            title: p.title, sub: reach(p), middle: p.ends_on ? `${day(p.starts_on)} to ${day(p.ends_on)}` : `From ${day(p.starts_on)}`,
            value: p.percent_off === null ? 'None' : `${p.percent_off}% off`, state: promoState(p), open: () => editPromo(p),
        })), 'No promos yet. Add one to show it on the home page.'),
    ];
}

function editPromo(p) {
    const covers = p?.product_id ? `product:${p.product_id}` : p?.category ? `category:${p.category}` : '';
    details(p ? p.title : 'New promo', form({
        action: p ? 'Save promo' : 'Add promo',
        children: [
            field('Title', { name: 'title', maxlength: 60, value: p?.title, required: true }),
            field('Details (optional)', { name: 'body', rows: 3, maxlength: 240, value: p?.body }),
            field('Discount %', { name: 'percent_off', inputmode: 'numeric', value: p?.percent_off ?? '' }, 'Leave empty to announce something without a discount'),
            field('Covers', { name: 'covers', value: covers, options: [
                ['', 'The whole shop'],
                ...Object.entries(CATEGORIES).map(([key, name]) => [`category:${key}`, `All ${name.toLowerCase()}`]),
                ...data.products.map(x => [`product:${x.id}`, x.name]),
            ] }),
            el('div', { class: 'pair' },
                field('Starts', { name: 'starts_on', type: 'date', value: p?.starts_on ?? new Date().toISOString().slice(0, 10), required: true }),
                field('Last day (optional)', { name: 'ends_on', type: 'date', value: p?.ends_on ?? '' })),
            el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'active', checked: p?.active ?? true }), 'Switched on'),
        ],
        async submit(values) {
            const [kind, target] = values.covers.split(':');
            const percent = values.percent_off.trim().replace(/%$/, '');
            if (percent && !/^\d+$/.test(percent)) throw new Error('Write the discount as a whole number, like 20.');
            await api(p ? `promos?id=${p.id}` : 'promos', { method: p ? 'PATCH' : 'POST', body: {
                title: values.title, body: values.body, percent_off: percent ? Number(percent) : null,
                category: kind === 'category' ? target : null, product_id: kind === 'product' ? Number(target) : null,
                starts_on: values.starts_on, ends_on: values.ends_on, active: values.active === 'on',
            } });
            dialog.close();
            say(`${values.title} is saved.`);
            await refresh();
        },
    }), p && el('button', { class: 'text-link danger', type: 'button', onclick: () => confirmFirst(`Delete ${p.title}?`, 'It leaves the shop right away and prices go back to normal.', 'Delete promo',
        () => save(`promos?id=${p.id}`, { method: 'DELETE' }, 'Promo deleted.')) }, 'Delete promo'));
}

/* Staff and customers */

function showPassword(name, login, password) {
    dialog.close();
    ask.replaceChildren(el('h2', {}, 'Temporary password'),
        el('p', {}, `Give this to ${name}. It’s shown only once, and they choose their own when they sign in.`),
        el('p', { class: 'secret' }, el('span', {}, `Sign in as ${login}`), el('strong', {}, password)),
        button('Done', () => ask.close(), ''));
    openDialog(ask);
}

const personList = (people, middle, empty) => list(['Name', 'Joined', middle, 'Account'], people.map(u => row({
    title: u.name, sub: u.login, middle: day(u.created_at), value: u.role === 'customer' ? String(u.orders) : u.must_change ? 'Temporary' : 'Own',
    state: u.active ? tag('delivered', 'Active') : tag('cancelled', 'Disabled'), open: () => showPerson(u),
})), empty);

function showPerson(u) {
    details(u.name,
        el('p', { class: 'state' }, u.active ? tag('delivered', 'Active') : tag('cancelled', 'Disabled'), `Joined ${day(u.created_at)}`),
        el('p', {}, `Signs in as ${u.login}.`, u.must_change ? ' Still on a temporary password.' : ''),
        u.role === 'staff' && u.twofa && el('p', { class: 'intro' }, 'Two-step sign-in is on for this account.'),
        u.role === 'customer' && el('div', { class: 'actions' }, contact(u.login, `Hello ${u.name}, this is Didi Good Essentials.`)),
        u.role === 'staff' && u.twofa && el('div', { class: 'actions' },
            button('Turn off their two-step', () => confirmFirst(`Turn off two-step for ${u.name}?`, 'Use this only if they’ve lost their phone and recovery codes. They’ll sign in with just their password until they turn it on again.', 'Turn it off',
                () => save(`people?id=${u.id}`, { method: 'PATCH', body: { twofa: false } }, `Two-step is off for ${u.name}.`)))),
        el('div', { class: 'actions actions-end' },
            button('Reset password', () => confirmFirst(`Reset ${u.name}’s password?`, 'Their current password stops working and they’re signed out everywhere. You get a temporary one to give them.', 'Reset password', async () => {
                try {
                    const { password } = await api(`people?id=${u.id}`, { method: 'PATCH', body: { reset: true } });
                    showPassword(u.name, u.login, password);
                } catch (err) { say(err.message, true); }
                refresh();
            })),
            u.active
                ? button('Disable account', () => confirmFirst(`Disable ${u.name}?`, 'They’re signed out right away and can’t sign in until you enable them again.', 'Disable account', () => save(`people?id=${u.id}`, { method: 'PATCH', body: { active: false } }, `${u.name} is disabled.`)))
                : button('Enable account', finish(() => save(`people?id=${u.id}`, { method: 'PATCH', body: { active: true } }, `${u.name} can sign in again.`)), '')));
}

function drawStaff() {
    return [
        heading('Staff', add('Add staff', addStaff)),
        el('p', { class: 'intro' }, 'Staff can handle orders, products, messages and promos. Only you can see this page and the customer list.'),
        personList(data.people.filter(u => u.role === 'staff'), 'Password', 'No staff yet.'),
    ];
}

function addStaff() {
    details('New staff member', form({
        action: 'Add staff',
        children: [
            field('Name', { name: 'name', maxlength: 80, required: true }),
            field('Username', { name: 'login', maxlength: 30, autocapitalize: 'none', autocomplete: 'off', required: true }, 'They sign in with this, for example ama'),
        ],
        async submit(values) {
            const { password } = await api('people', { method: 'POST', body: values });
            showPassword(values.name, values.login.trim().toLowerCase(), password);
            refresh();
        },
    }));
}

function drawCustomers() {
    return [
        heading('Customers', exporter('customers')),
        el('p', { class: 'intro' }, 'If someone forgets their password, check you’re speaking to the right person on their phone number, then reset it.'),
        personList(data.people.filter(u => u.role === 'customer'), 'Orders', 'No customers yet. An account is created at checkout.'),
    ];
}

/* Security */

function drawSecurity() {
    const signOutOthers = () => confirmFirst('Sign out your other devices?', 'You stay signed in here. Use this if you lost a phone or signed in on someone else’s.', 'Sign out others',
        () => save('session?others=1', { method: 'DELETE' }, 'Your other devices are signed out.'));
    return [
        heading('Security', button('Sign out other devices', signOutOthers)),
        el('p', { class: 'intro' }, `You sign in as ${me.login}, and stay signed in while this page is open. Changing your password signs you out on every other device.`),
        el('div', { class: 'narrow' }, el('h2', {}, 'Change password'), passwordForm({ least: 10, done: user => { remember(user); say('Your password is changed.'); refresh(); } })),
        twoStepSection(),
        me.role === 'admin' && el('section', { class: 'log' },
            el('h2', {}, 'Recent activity'),
            el('p', { class: 'intro' }, 'Sign-ins and sensitive changes by you and your staff. If you see one you don’t recognise, change your password.'),
            data.activity.length
                ? el('ul', {}, data.activity.map(a => el('li', { class: 'row' },
                    el('span', { class: 'row-main' }, el('span', { class: 'row-title' }, a.what), el('span', { class: 'row-sub' }, `${a.who}, ${a.device}`)),
                    el('time', { class: 'row-state', datetime: a.at }, when(a.at)))))
                : nothing('Nothing yet. The next sign-in appears here.')),
    ].filter(Boolean);
}

/* Two-step sign-in. The state is fetched when the Security page opens, then the box is filled in. */

function twoStepSection() {
    const box = el('div', { class: 'narrow' }, el('h2', {}, 'Two-step sign-in'), el('p', { class: 'intro' }, 'Loading…'));
    (async () => {
        try {
            const state = await api('twofa');
            box.replaceChildren(el('h2', {}, 'Two-step sign-in'), ...(state.on ? twoStepOn(state) : twoStepOff()));
        } catch (err) {
            box.replaceChildren(el('h2', {}, 'Two-step sign-in'), el('p', { class: 'form-error' }, err.message));
        }
    })();
    return box;
}

function twoStepOff() {
    return [
        el('p', { class: 'intro' }, 'Add a second step to your sign-in: a code from an authenticator app on your phone, so a stolen password alone can’t get in.'),
        button('Turn on authenticator app', startSetup, 'btn'),
    ];
}

function twoStepOn(state) {
    const low = state.recoveryLeft <= 2;
    return [
        el('p', {}, tag('delivered', 'On'), ' You enter a code from your authenticator app each time you sign in.'),
        el('p', { class: low ? 'form-error' : 'intro' }, `${state.recoveryLeft} recovery ${state.recoveryLeft === 1 ? 'code' : 'codes'} left.${low ? ' Make new ones soon.' : ''}`),
        el('div', { class: 'actions' },
            button('Show new recovery codes', () => askThenCode('Make new recovery codes', 'This replaces any codes you had. Save the new ones.', 'recovery')),
            button('Turn off two-step', () => askThenCode('Turn off two-step sign-in', 'You’ll sign in with only your password again.', 'disable'))),
    ];
}

function startSetup() {
    details('Turn on authenticator app',
        el('p', {}, 'Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password…), then enter the 6-digit code it shows.'),
        el('div', { class: 'setup-qr' }, el('p', { class: 'intro' }, 'Loading…')),
    );
    const area = $('.setup-qr', dialog);
    (async () => {
        try {
            const { secret, qr } = await api('twofa', { method: 'POST', body: { action: 'setup' } });
            area.replaceChildren(
                el('img', { class: 'qr', src: qr, alt: '', width: 232, height: 232 }),
                el('p', { class: 'aside' }, 'Can’t scan? Type this key into the app instead:'),
                el('p', { class: 'secret' }, el('strong', {}, secret.replace(/(.{4})/g, '$1 ').trim())),
                form({
                    action: 'Turn it on',
                    children: [
                        field('6-digit code from the app', { name: 'code', autocomplete: 'one-time-code', autocapitalize: 'none', required: true }),
                        field('Your password', { name: 'password', type: 'password', autocomplete: 'current-password', required: true }),
                    ],
                    async submit(values) {
                        const { codes } = await api('twofa', { method: 'POST', body: { action: 'enable', secret, code: values.code.trim(), password: values.password } });
                        showRecoveryCodes(codes, 'Two-step sign-in is on. Save these recovery codes somewhere safe.');
                        refresh();
                    },
                }));
        } catch (err) { area.replaceChildren(el('p', { class: 'form-error' }, err.message)); }
    })();
}

/** Asks for the password before a two-step change, and a current code when making new recovery codes. */
function askThenCode(title, intro, action) {
    const needsCode = action === 'recovery';
    details(title, form({
        action: title,
        children: [
            el('p', {}, intro),
            needsCode && field('6-digit code from the app', { name: 'code', autocomplete: 'one-time-code', autocapitalize: 'none', required: true }),
            field('Your password', { name: 'password', type: 'password', autocomplete: 'current-password', required: true }),
        ],
        async submit(values) {
            const body = { action, password: values.password, ...(needsCode && { code: values.code.trim() }) };
            const res = await api('twofa', { method: 'POST', body });
            if (res.codes) showRecoveryCodes(res.codes, 'Here are your new recovery codes. The old ones no longer work.');
            else { dialog.close(); say('Two-step sign-in is off.'); }
            refresh();
        },
    }));
}

function showRecoveryCodes(codes, intro) {
    dialog.close();
    ask.replaceChildren(el('h2', {}, 'Recovery codes'),
        el('p', {}, intro),
        el('p', { class: 'intro' }, 'Each code works once, if you ever can’t use your phone. They’re shown only now.'),
        el('ul', { class: 'codes' }, codes.map(code => el('li', {}, code))),
        button('Done', () => ask.close(), ''));
    openDialog(ask);
}

/* Start. Leaving the dashboard, however briefly, means signing in again. Only a refresh carries on:
   the key waits in this tab while the page reloads, and any other way of arriving throws it away.
   People who didn't come through the footer logo go to the shop. */

const WAITING = 'didigood-key';
const store = {
    get(name) { try { return sessionStorage.getItem(name); } catch { return null; } },
    set(name, value) { try { sessionStorage.setItem(name, value); } catch { /* a refresh then asks to sign in */ } },
    remove(name) { try { sessionStorage.removeItem(name); } catch { /* nothing was kept */ } },
};

addEventListener('pagehide', () => { if (me?.key) store.set(WAITING, JSON.stringify({ key: me.key, left: Date.now() })); });
addEventListener('pageshow', e => {
    // The Back button can bring the old page back as it was
    if (!e.persisted || !me) return;
    store.remove(WAITING);
    location.reload();
});

function keyAfterRefresh() {
    const kept = JSON.parse(store.get(WAITING));
    store.remove(WAITING);
    const [visit] = performance.getEntriesByType('navigation');
    // A browser reopening an old tab also calls it a reload, so the page must have closed just now
    return visit?.type === 'reload' && kept && performance.timeOrigin < kept.left + 5000 ? kept.key : null;
}

async function start() {
    const key = keyAfterRefresh();
    if (key) {
        useDeskKey(key);
        const { user } = await api('session');
        if (user && user.role !== 'customer') return enter({ ...user, key });
    }
    if (store.get('didigood-door') !== 'open') return location.replace('index.html');
    askToSignIn();
}
start().catch(err => gate([el('h1', {}, 'Team sign in'), el('p', { class: 'form-error' }, err.message), button('Try again', () => location.reload(), '')]));
