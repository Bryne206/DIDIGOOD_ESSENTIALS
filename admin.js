import { $, $$, api, day, el, field, form, logo, money, openDialog, passwordForm } from './ui.js';

const app = $('#app');
const dialog = $('#dialog');
const CATEGORIES = { cleaners: 'Cleaners', soaps: 'Soaps and laundry', tools: 'Tools' };
const STATUS = { new: 'New', confirmed: 'Confirmed', delivered: 'Delivered', cancelled: 'Cancelled' };
const LOW = 5;

let me;
let data = { orders: [], messages: [], products: [], promos: [], people: [] };
let view = 'today';
let orderFilter = 'open';
let timer;

const VIEWS = {
    today: { name: 'Today', draw: drawToday },
    orders: { name: 'Orders', draw: drawOrders, count: () => data.orders.filter(o => o.status === 'new').length },
    stock: { name: 'Stock Room', draw: drawStock },
    inbox: { name: 'Inbox', draw: drawInbox, count: () => data.messages.filter(m => m.status === 'new').length },
    promos: { name: 'Promos', draw: drawPromos },
    team: { name: 'Team', draw: drawTeam, admin: true },
    customers: { name: 'Customers', draw: drawCustomers, admin: true },
    account: { name: 'My Password', draw: drawAccount },
};

/* Signing in */

function gate(content) {
    clearInterval(timer);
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
                const { user } = await api('session', { method: 'POST', body: { ...values, team: true } });
                enter(user, values.password);
            },
        }),
        el('p', { class: 'aside' }, 'Forgot your password? Ask the admin to reset it.'),
        el('p', {}, el('a', { href: 'index.html' }, 'Back to the shop')),
    ]);
}

async function enter(user, typed) {
    me = user;
    if (user.mustChange) {
        return gate([el('h1', {}, `Welcome, ${user.name.split(' ')[0]}`), passwordForm({ current: typed, done: enter, intro: 'Your password is temporary. Choose your own to open the dashboard.' })]);
    }
    drawFrame();
    await refresh();
    clearInterval(timer);
    timer = setInterval(() => { if (!document.hidden && !dialog.open) refresh({ quiet: true }); }, 30000);
}

/* Frame and data */

function drawFrame() {
    app.className = 'frame';
    app.replaceChildren(
        el('aside', { class: 'side' },
            el('a', { href: 'index.html', 'aria-label': 'Open the shop' }, logo(true)),
            el('nav', { 'aria-label': 'Dashboard' }, Object.entries(VIEWS).filter(([, v]) => !v.admin || me.role === 'admin').map(([key, v]) =>
                el('button', { type: 'button', 'data-view': key, onclick: () => go(key) }, v.name, el('span', { class: 'count' })))),
            el('p', { class: 'who' }, me.name, el('button', { class: 'text-link', type: 'button', onclick: leave }, 'Sign out'))),
        el('main', { id: 'main' }, el('p', { class: 'notice', role: 'status' }), el('div', { class: 'view' }, el('p', {}, 'Loading…'))));
}

async function leave() {
    await api('session', { method: 'DELETE' }).catch(() => {});
    location.href = 'index.html';
}

function go(key) {
    view = key;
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
    const waiting = VIEWS.orders.count() + VIEWS.inbox.count();
    document.title = `${waiting ? `(${waiting}) ` : ''}Dashboard | Didi Good Essentials`;
    $('.view').replaceChildren(...VIEWS[view].draw());
}

const say = (message, bad = false) => {
    const notice = $('.notice');
    if (!notice) return;
    notice.textContent = message;
    notice.classList.toggle('is-bad', bad);
};

let loads = 0;
async function refresh({ quiet = false } = {}) {
    const load = ++loads;
    try {
        const names = ['orders', 'messages', 'products', 'promos', ...(me.role === 'admin' ? ['people'] : [])];
        const paths = { products: 'products?all=1', promos: 'promos?all=1' };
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
    }
}

/** Saves a change, then shows the fresh data. Reports a failure at the top of the page. */
async function save(path, options, message) {
    say('');
    try {
        await api(path, options);
        if (message) say(message);
    } catch (err) {
        if (err.status === 401) return askToSignIn();
        say(err.message, true);
        scrollTo(0, 0);
    }
    await refresh();
}

const button = (label, onclick, kind = 'btn-line') => el('button', { class: `btn btn-small ${kind}`, type: 'button', onclick }, label);
const heading = (title, ...actions) => el('div', { class: 'view-head' }, el('h1', {}, title), ...actions);
const nothing = message => el('p', { class: 'nothing' }, message);

function sheet(title, ...content) {
    dialog.replaceChildren(
        el('div', { class: 'drawer-head' }, el('h2', {}, title), el('button', { class: 'close', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, '×')),
        el('div', { class: 'sheet-body' }, ...content));
    openDialog(dialog);
}

/** Asks before anything that can't be taken back or that locks someone out. */
function confirmFirst(title, detail, action, run) {
    sheet(title, el('p', {}, detail), el('div', { class: 'actions' },
        button(action, () => { dialog.close(); run(); }, ''), button('Go back', () => dialog.close())));
}

function contact(phone, message) {
    const digits = phone.replace(/^0(?=\d{9}$)/, '233').replace(/^\+/, '');
    return [
        el('a', { class: 'btn btn-small btn-line', href: `tel:${phone}` }, `Call ${phone}`),
        el('a', { class: 'btn btn-small btn-line', href: `https://wa.me/${digits}?text=${encodeURIComponent(message)}`, target: '_blank', rel: 'noopener' }, 'WhatsApp'),
    ];
}

const when = value => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/* Today */

function drawToday() {
    const month = new Date().toISOString().slice(0, 7);
    const sold = data.orders.filter(o => o.status === 'delivered' && o.created_at.startsWith(month)).reduce((sum, o) => sum + o.total, 0);
    const newOrders = data.orders.filter(o => o.status === 'new');
    const unread = data.messages.filter(m => m.status === 'new');
    const low = data.products.filter(p => p.active && p.stock !== null && p.stock <= LOW).sort((a, b) => a.stock - b.stock);
    const unsure = data.products.filter(p => p.needs_review);
    const figure = (value, label, target) => el('button', { type: 'button', onclick: () => go(target) }, el('strong', {}, value), el('span', {}, label));
    return [
        heading(`Hello, ${me.name.split(' ')[0]}`, el('p', {}, new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))),
        el('div', { class: 'figures' },
            figure(newOrders.length, newOrders.length === 1 ? 'new order' : 'new orders', 'orders'),
            figure(unread.length, unread.length === 1 ? 'new message' : 'new messages', 'inbox'),
            figure(low.length, 'running low', 'stock'),
            figure(money(sold), 'delivered from this month’s orders', 'orders')),
        unsure.length > 0 && el('section', { class: 'todo' },
            el('h2', {}, 'Check these prices'),
            el('p', {}, 'These products went up with an estimated price. Open each one, set your price and save.'),
            el('div', { class: 'actions' }, unsure.map(p => button(`${p.name}, ${money(p.price)}`, () => editProduct(p))))),
        el('section', {}, el('h2', {}, 'Waiting for you'),
            newOrders.length + unread.length ? [...newOrders.slice(0, 5).map(orderCard), ...unread.slice(0, 5).map(messageCard)] : nothing('Nothing waiting. New orders and messages show up here.')),
        low.length > 0 && el('section', {}, el('h2', {}, 'Running low'), stockTable(low)),
    ].filter(Boolean);
}

/* Orders */

function orderCard(o) {
    const move = (status, label, kind) => button(label, () => save(`orders?id=${o.id}`, { method: 'PATCH', body: { status } }, `Order ${o.id} is now ${STATUS[status].toLowerCase()}.`), kind);
    const cancel = button('Cancel order', () => confirmFirst(`Cancel order ${o.id}?`, 'The items go back into stock. The customer sees it as cancelled.', 'Cancel order',
        () => save(`orders?id=${o.id}`, { method: 'PATCH', body: { status: 'cancelled' } }, `Order ${o.id} is cancelled.`)));
    const actions = {
        new: [move('confirmed', 'Confirm', ''), cancel],
        confirmed: [move('delivered', 'Mark delivered', ''), cancel],
        delivered: [move('confirmed', 'Not delivered yet')],
        cancelled: [move('new', 'Reopen')],
    }[o.status];
    return el('article', { class: 'item' },
        el('div', { class: 'item-head' }, el('h3', {}, `Order ${o.id}`), el('span', { class: `tag tag-${o.status}` }, STATUS[o.status]), el('time', { datetime: o.created_at }, when(o.created_at))),
        el('div', { class: 'item-columns' },
            el('div', {}, el('p', {}, el('strong', {}, o.customer_name)), el('p', { class: 'keep-lines' }, o.address), o.note && el('p', { class: 'keep-lines note' }, o.note)),
            el('ul', {}, o.items.map(i => el('li', {}, el('span', {}, `${i.qty} × ${i.name}`), el('span', {}, money(i.price * i.qty)))),
                el('li', { class: 'sum' }, el('span', {}, 'Total'), el('span', {}, money(o.total))))),
        el('div', { class: 'actions' }, actions, contact(o.phone, `Hello ${o.customer_name}, this is Didi Good Essentials about your order ${o.id}.`)));
}

function drawOrders() {
    const filters = { open: 'Open', new: 'New', confirmed: 'Confirmed', delivered: 'Delivered', cancelled: 'Cancelled', all: 'All' };
    const match = o => orderFilter === 'all' || (orderFilter === 'open' ? ['new', 'confirmed'].includes(o.status) : o.status === orderFilter);
    const shown = data.orders.filter(match);
    return [
        heading('Orders'),
        el('div', { class: 'chips', role: 'group', 'aria-label': 'Show orders' }, Object.entries(filters).map(([key, name]) =>
            el('button', { type: 'button', 'aria-pressed': String(orderFilter === key), onclick: () => { orderFilter = key; draw(); } }, name))),
        ...(shown.length ? shown.map(orderCard) : [nothing(data.orders.length ? 'No orders here.' : 'No orders yet. They appear here as soon as a customer checks out.')]),
    ];
}

/* Stock Room */

function stockTable(products) {
    const change = (p, by) => save(`products?id=${p.id}`, { method: 'PATCH', body: { adjust: by } });
    return el('ul', { class: 'stock' }, products.map(p => el('li', { class: p.active ? '' : 'is-hidden' },
        el('div', { class: 'thumb' }, el('img', { src: p.image || 'assets/images/mark.svg', alt: '' })),
        el('div', { class: 'stock-name' }, el('h3', {}, p.name),
            el('p', {}, [CATEGORIES[p.category], p.size].filter(Boolean).join(', ')),
            el('p', { class: 'flags' },
                !p.active && el('span', { class: 'tag tag-cancelled' }, 'Hidden'),
                p.needs_review && el('span', { class: 'tag tag-new' }, 'Check price'),
                p.active && p.stock !== null && p.stock <= LOW && el('span', { class: 'tag tag-low' }, p.stock ? 'Low' : 'Sold out'))),
        el('p', { class: 'price' }, p.price === null ? 'No price' : money(p.price)),
        p.stock === null
            ? el('p', { class: 'stepper' }, 'Not counted')
            : el('div', { class: 'stepper' },
                el('button', { type: 'button', 'aria-label': `One less ${p.name}`, disabled: p.stock === 0, onclick: () => change(p, -1) }, '−'),
                el('span', {}, p.stock),
                el('button', { type: 'button', 'aria-label': `One more ${p.name}`, onclick: () => change(p, 1) }, '+')),
        button('Edit', () => editProduct(p)))));
}

function drawStock() {
    const counted = data.products.some(p => p.stock !== null);
    return [
        heading('Stock Room', button('Add product', () => editProduct(), '')),
        !counted && el('p', { class: 'todo' }, 'No product has a stock count yet, so customers can always order. Open a product and enter how many you have to start counting.'),
        data.products.length ? stockTable(data.products) : nothing('No products yet.'),
    ].filter(Boolean);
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
    const preview = el('img', { class: 'preview', src: p?.image || 'assets/images/mark.svg', alt: '' });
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
            // Send stock only when it was edited, so an order placed meanwhile isn't undone
            const stock = readCount(values.stock);
            if (!p || stock !== p.stock) body.stock = stock;
            if (values.photo.size) body.image = (await api('image', { method: 'POST', body: { data: await shrink(values.photo) } })).image;
            await api(p ? `products?id=${p.id}` : 'products', { method: p ? 'PATCH' : 'POST', body });
            dialog.close();
            say(`${values.name} is saved.`);
            await refresh();
        },
    });
    sheet(p ? p.name : 'New product', editor, p && el('button', { class: 'text-link danger', type: 'button', onclick: () => confirmFirst(`Delete ${p.name}?`, 'It leaves the shop for good. Past orders keep its name and price. To take it off sale for a while, untick “Show in the shop” instead.', 'Delete product',
        () => save(`products?id=${p.id}`, { method: 'DELETE' }, `${p.name} is deleted.`)) }, 'Delete product'));
}

/* Inbox */

function messageCard(m) {
    const replied = m.status === 'replied';
    return el('article', { class: 'item' },
        el('div', { class: 'item-head' }, el('h3', {}, m.name), el('span', { class: `tag tag-${replied ? 'delivered' : 'new'}` }, replied ? 'Replied' : 'New'), el('time', { datetime: m.created_at }, when(m.created_at))),
        el('p', { class: 'keep-lines' }, m.body),
        el('div', { class: 'actions' },
            button(replied ? 'Mark as new' : 'Mark replied', () => save(`messages?id=${m.id}`, { method: 'PATCH', body: { status: replied ? 'new' : 'replied' } }), replied ? 'btn-line' : ''),
            contact(m.phone, `Hello ${m.name}, this is Didi Good Essentials. Thank you for your message.`),
            button('Delete', () => confirmFirst('Delete this message?', `The message from ${m.name} is removed for good.`, 'Delete message', () => save(`messages?id=${m.id}`, { method: 'DELETE' }, 'Message deleted.')))));
}

function drawInbox() {
    return [heading('Inbox'), ...(data.messages.length ? data.messages.map(messageCard) : [nothing('No messages yet. Anything sent from “Say Hello” lands here.')])];
}

/* Promos */

const reach = p => p.product_id ? data.products.find(x => x.id === p.product_id)?.name ?? 'One product' : p.category ? `All ${CATEGORIES[p.category].toLowerCase()}` : 'The whole shop';

function drawPromos() {
    return [
        heading('Promos', button('Add promo', () => editPromo(), '')),
        el('p', {}, 'Live promos show under “Suds & Savings” on the home page. A discount changes the shop price by itself, and the old price is shown crossed out.'),
        ...(data.promos.length ? data.promos.map(p => el('article', { class: 'item' },
            el('div', { class: 'item-head' }, el('h3', {}, p.title), el('span', { class: `tag tag-${p.live ? 'delivered' : 'cancelled'}` }, p.live ? 'Live' : !p.active ? 'Off' : p.starts_on > new Date().toISOString().slice(0, 10) ? 'Starts soon' : 'Ended')),
            p.body && el('p', {}, p.body),
            el('p', {}, [p.percent_off === null ? 'No discount' : `${p.percent_off}% off`, reach(p), `${day(p.starts_on)} to ${p.ends_on ? day(p.ends_on) : 'when you switch it off'}`].join(', ')),
            el('div', { class: 'actions' }, button('Edit', () => editPromo(p)),
                button('Delete', () => confirmFirst(`Delete ${p.title}?`, 'It leaves the shop right away and prices go back to normal.', 'Delete promo', () => save(`promos?id=${p.id}`, { method: 'DELETE' }, 'Promo deleted.')))))) : [nothing('No promos yet. Add one to show it on the home page.')]),
    ];
}

function editPromo(p) {
    const covers = p?.product_id ? `product:${p.product_id}` : p?.category ? `category:${p.category}` : '';
    sheet(p ? p.title : 'New promo', form({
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
    }));
}

/* Team and customers */

function showPassword(name, login, password) {
    sheet('Temporary password',
        el('p', {}, `Give this to ${name}. It’s shown only once, and they choose their own when they sign in.`),
        el('p', { class: 'secret' }, el('span', {}, `Sign in as ${login}`), el('strong', {}, password)),
        button('Done', () => dialog.close(), ''));
}

function personCard(u) {
    const detail = [u.login, u.role === 'customer' && `${u.orders} ${u.orders === 1 ? 'order' : 'orders'}`, `since ${day(u.created_at)}`, u.must_change && 'has a temporary password'].filter(Boolean).join(', ');
    return el('article', { class: 'item person' },
        el('div', {}, el('div', { class: 'item-head' }, el('h3', {}, u.name), !u.active && el('span', { class: 'tag tag-cancelled' }, 'Disabled')), el('p', {}, detail)),
        el('div', { class: 'actions' },
            button('Reset password', () => confirmFirst(`Reset ${u.name}’s password?`, 'Their current password stops working and they’re signed out everywhere. You get a temporary one to give them.', 'Reset password', async () => {
                try {
                    const { password } = await api(`people?id=${u.id}`, { method: 'PATCH', body: { reset: true } });
                    showPassword(u.name, u.login, password);
                } catch (err) { say(err.message, true); }
                refresh();
            })),
            u.active
                ? button('Disable', () => confirmFirst(`Disable ${u.name}?`, 'They’re signed out right away and can’t sign in until you enable them again.', 'Disable account', () => save(`people?id=${u.id}`, { method: 'PATCH', body: { active: false } }, `${u.name} is disabled.`)))
                : button('Enable', () => save(`people?id=${u.id}`, { method: 'PATCH', body: { active: true } }, `${u.name} can sign in again.`), '')));
}

function drawTeam() {
    const staff = data.people.filter(u => u.role === 'staff');
    return [
        heading('Team', button('Add staff', addStaff, '')),
        el('p', {}, 'Staff can handle orders, stock, messages and promos. Only you can see this page and the customer list.'),
        ...(staff.length ? staff.map(personCard) : [nothing('No staff yet.')]),
    ];
}

function addStaff() {
    sheet('New staff member', form({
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
    const customers = data.people.filter(u => u.role === 'customer');
    return [
        heading('Customers'),
        el('p', {}, 'When someone forgets their password, check you’re speaking to the right person on the phone number below, then reset it.'),
        ...(customers.length ? customers.map(personCard) : [nothing('No customers yet. An account is created at checkout.')]),
    ];
}

function drawAccount() {
    return [
        heading('My Password'),
        el('p', {}, `You sign in as ${me.login}. Changing your password signs you out on every other device.`),
        el('div', { class: 'narrow' }, passwordForm({ done: user => { me = user; say('Your password is changed.'); draw(); } })),
    ];
}

/* Start. People who didn't come through the footer logo and aren't signed in go to the shop. */

let door = null;
try { door = sessionStorage.getItem('didigood-door'); } catch { /* treated as closed */ }
api('session').then(({ user }) => {
    if (user && user.role !== 'customer') return enter(user);
    if (door === 'open') return askToSignIn();
    location.replace('index.html');
}).catch(err => {
    if (door !== 'open') return location.replace('index.html');
    gate([el('h1', {}, 'Team sign in'), el('p', { class: 'form-error' }, err.message), button('Try again', () => location.reload(), '')]);
});
