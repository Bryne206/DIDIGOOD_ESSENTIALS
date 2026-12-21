import { $, api, day, el, money, passwordForm } from './ui.js';
import { currentUser, signInPanel } from './shop.js';

const room = $('.room');
const STATUS = { new: 'Received', confirmed: 'Confirmed', delivered: 'Delivered', cancelled: 'Cancelled' };

const problem = err => room.replaceChildren(el('h1', {}, 'Your Corner'), el('p', {}, err.message), el('button', { class: 'btn', type: 'button', onclick: start }, 'Try again'));

async function inside(user) {
    let orders;
    try { orders = await api('account'); } catch (err) { return problem(err); }
    const changed = el('p', { role: 'status' });
    const security = el('details', {}, el('summary', {}, 'Change password'), passwordForm({
        done: () => { security.open = false; changed.textContent = 'Your password is changed. Other devices are signed out.'; },
    }));
    room.className = 'room';
    room.replaceChildren(
        el('h1', {}, `Hello, ${user.name.split(' ')[0]}`),
        el('div', { class: 'room-columns' }, el('section', {},
            el('h2', {}, 'Your orders'),
            orders.length
                ? el('ul', { class: 'my-orders' }, orders.map(o => el('li', {},
                    el('div', { class: 'my-order-head' }, el('h3', {}, `Order ${o.id}`), el('span', { class: `tag tag-${o.status}` }, STATUS[o.status]), el('time', { datetime: o.created_at }, day(o.created_at))),
                    el('p', {}, o.items.map(i => `${i.qty} × ${i.name}`).join(', ')),
                    el('p', { class: 'price' }, money(o.total)))))
                : el('p', {}, 'No orders yet. ', el('a', { href: 'products.html' }, 'Browse the shelf'))),
        el('section', { class: 'my-settings' },
            el('h2', {}, 'Your details'),
            el('p', {}, `${user.name}, ${user.login}`),
            security, changed,
            el('button', { class: 'btn btn-small btn-line', type: 'button', onclick: async () => { await api('session', { method: 'DELETE' }).catch(() => {}); location.reload(); } }, 'Sign out'))));
}

async function start() {
    let user;
    try { user = await currentUser(); } catch (err) { return problem(err); }
    if (user && !user.mustChange) return inside(user);
    room.className = 'room is-gate';
    room.replaceChildren(el('h1', {}, 'Your Corner'), signInPanel(inside, { intro: 'Sign in to order and to see how your orders are doing.' }));
}
start();
