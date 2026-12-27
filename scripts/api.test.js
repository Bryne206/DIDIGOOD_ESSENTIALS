// Needs a Postgres on this computer whose database may be wiped:
//   DATABASE_URL=postgres://postgres@127.0.0.1:5432/didigood_test npm test
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import readExcelFile from 'read-excel-file/node';

const url = new URL(process.env.DATABASE_URL ?? 'postgres://missing');
if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) {
    throw new Error('Tests erase the database, so DATABASE_URL must be local and its name must end in _test.');
}
const { query, hashPassword } = await import('../lib/server.js');
const { server } = await import('./dev.js');
let base;

/** A browser of its own: keeps its cookie and dashboard key between calls. `leave` forgets the key, as closing the page does. */
function visitor() {
    let cookie = '', key = '';
    const call = async (method, path, body) => {
        const res = await fetch(`${base}/api/${path}`, { method, headers: { cookie, 'X-Desk-Key': key, ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
        const set = res.headers.get('set-cookie');
        if (set) cookie = set.split(';')[0];
        const data = await res.json();
        key = data?.user?.key ?? key;
        return { status: res.status, data, headers: res.headers };
    };
    return Object.assign(call, { leave() { key = ''; } });
}
const order = (total, items, extra = {}) => ({ requestId: crypto.randomUUID(), phone: '0241234567', address: 'Osu, Accra', total, items, ...extra });
const today = new Date().toISOString().slice(0, 10);
const stockOf = async slug => (await query('select stock from products where slug = $1', [slug]))[0].stock;
const idOf = async slug => (await query('select id from products where slug = $1', [slug]))[0].id;

const admin = visitor(), ama = visitor(), kofi = visitor(), stranger = visitor();

before(async () => {
    await query('drop schema public cascade');
    await query('create schema public');
    for (const file of ['schema', 'seed']) await query(await readFile(new URL(`../db/${file}.sql`, import.meta.url), 'utf8'));
    await query(`insert into users (role, login, name, password, must_change) values ('admin', 'felix', 'Felix', $1, true)`, [await hashPassword('temporary-1')]);
    await new Promise(done => server.listen(0, done));
    base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); setTimeout(() => process.exit(), 100); });

test('a temporary password must be replaced before the dashboard opens', async () => {
    assert.equal((await admin('POST', 'session', { login: 'Felix', password: 'wrong-one', team: true })).status, 401);
    const signedIn = await admin('POST', 'session', { login: 'Felix', password: 'temporary-1', team: true });
    assert.equal(signedIn.data.user.mustChange, true);
    assert.match(signedIn.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    assert.equal((await admin('GET', 'orders')).status, 403);
    assert.equal((await admin('PATCH', 'account', { current: 'temporary-1', password: 'short' })).status, 400);
    assert.equal((await admin('PATCH', 'account', { current: 'temporary-1', password: 'my-own-password' })).status, 200);
    assert.equal((await admin('GET', 'orders')).status, 200);
});

test('two-step sign-in needs the code at sign-in, and a recovery code works once', async () => {
    const PASSWORD = 'my-own-password';
    // A code the authenticator app would show now, worked out the RFC 6238 way.
    const codeFor = secret => {
        const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
        let bits = ''; for (const ch of secret) bits += A.indexOf(ch).toString(2).padStart(5, '0');
        const bytes = []; for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
        const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30)));
        const h = crypto.createHmac('sha1', Buffer.from(bytes)).update(buf).digest(); const o = h[h.length - 1] & 0xf;
        return ((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).toString().padStart(6, '0');
    };

    assert.equal((await admin('GET', 'twofa')).data.on, false);
    const { secret } = (await admin('POST', 'twofa', { action: 'setup' })).data;
    assert.equal((await admin('POST', 'twofa', { action: 'enable', secret, code: '000000', password: PASSWORD })).status, 400);
    assert.equal((await admin('POST', 'twofa', { action: 'enable', secret, code: codeFor(secret), password: 'wrong' })).status, 403);
    const enabled = await admin('POST', 'twofa', { action: 'enable', secret, code: codeFor(secret), password: PASSWORD });
    assert.equal(enabled.data.codes.length, 10);
    const recovery = enabled.data.codes[0];
    assert.equal((await admin('GET', 'twofa')).data.on, true);

    const prompt = await visitor()('POST', 'session', { login: 'felix', password: PASSWORD, team: true });
    assert.equal(prompt.data.twofa, true);
    assert.equal(prompt.data.user, undefined, 'no session until the code is given');
    assert.equal((await visitor()('POST', 'session', { login: 'felix', password: PASSWORD, team: true, code: '000000' })).status, 401);
    const ok = await visitor()('POST', 'session', { login: 'felix', password: PASSWORD, team: true, code: codeFor(secret) });
    assert.equal(ok.data.user.twofa, true);

    assert.equal((await visitor()('POST', 'session', { login: 'felix', password: PASSWORD, team: true, code: recovery })).status, 200);
    assert.equal((await visitor()('POST', 'session', { login: 'felix', password: PASSWORD, team: true, code: recovery })).status, 401, 'a recovery code works only once');

    assert.equal((await admin('POST', 'twofa', { action: 'disable', password: PASSWORD })).status, 200);
    assert.equal((await admin('GET', 'twofa')).data.on, false);
});

test('customers sign up, and one phone number has one account however it is written', async () => {
    assert.equal((await kofi('POST', 'account', { name: 'Kofi', phone: '+233 24 123 4567', password: 'kofi-password' })).status, 200);
    assert.equal((await stranger('POST', 'account', { name: 'Copy', phone: '024 123 4567', password: 'another-one' })).status, 409);
    assert.equal((await visitor()('POST', 'session', { login: '024-123-4567', password: 'kofi-password' })).status, 200);
    assert.equal((await visitor()('POST', 'session', { login: '0241234567', password: 'kofi-password', team: true })).status, 403);
});

test('ordering needs an account, and nobody but the team can use the dashboard', async () => {
    assert.equal((await stranger('POST', 'orders', order(2499, [{ slug: 'hand-sanitizer', qty: 1 }]))).status, 401);
    const doors = [['GET', 'orders'], ['PATCH', 'orders?id=1001', { status: 'new' }], ['GET', 'messages'], ['PATCH', 'messages?id=1', { status: 'new' }], ['DELETE', 'messages?id=1'],
        ['GET', 'products?all=1'], ['POST', 'products', {}], ['PATCH', 'products?id=1', { price: 1 }], ['DELETE', 'products?id=1'], ['POST', 'image', {}],
        ['GET', 'promos?all=1'], ['POST', 'promos', {}], ['PATCH', 'promos?id=1', {}], ['DELETE', 'promos?id=1'],
        ['GET', 'analytics'], ['GET', 'export?list=orders'], ['GET', 'people'], ['POST', 'people', {}], ['PATCH', 'people?id=1', { reset: true }]];
    for (const [method, path, body] of doors) {
        assert.equal((await stranger(method, path, body)).status, 401, `${method} ${path} signed out`);
        assert.equal((await kofi(method, path, body)).status, 403, `${method} ${path} as a customer`);
    }
});

test('an order charges the shop price, takes stock once, and gives it back when cancelled', async () => {
    const id = await idOf('hand-sanitizer');
    await admin('PATCH', `products?id=${id}`, { stock: 5 });
    const basket = [{ slug: 'hand-sanitizer', qty: 2 }, { slug: 'dish-brush', qty: 1 }];
    assert.equal((await kofi('POST', 'orders', order(1, basket))).status, 409);
    const wanted = order(2 * 2499 + 2500, basket);
    const first = await kofi('POST', 'orders', wanted);
    assert.equal(first.status, 200);
    assert.deepEqual((await kofi('POST', 'orders', wanted)).data, first.data);
    assert.equal(await stockOf('hand-sanitizer'), 3);
    assert.equal(await stockOf('dish-brush'), null);
    assert.equal((await kofi('GET', 'account')).data.length, 1);

    const change = status => admin('PATCH', `orders?id=${first.data.id}`, { status });
    await change('cancelled'); await change('cancelled');
    assert.equal(await stockOf('hand-sanitizer'), 5);
    await change('new');
    assert.equal(await stockOf('hand-sanitizer'), 3);
    await change('cancelled');
    await admin('PATCH', `products?id=${id}`, { stock: 1 });
    assert.equal((await change('new')).status, 409);
    assert.equal(await stockOf('hand-sanitizer'), 1);
});

test('ten people after three bottles: three get one', async () => {
    await admin('PATCH', `products?id=${await idOf('toilet-cleaner')}`, { stock: 3 });
    const results = await Promise.all(Array.from({ length: 10 }, () => kofi('POST', 'orders', order(1499, [{ slug: 'toilet-cleaner', qty: 1 }]))));
    assert.equal(results.filter(r => r.status === 200).length, 3);
    assert.equal(await stockOf('toilet-cleaner'), 0);
});

test('odd baskets are refused', async () => {
    const tryIt = async items => (await kofi('POST', 'orders', order(100, items))).status;
    assert.equal(await tryIt([]), 400);
    assert.equal(await tryIt([{ slug: 'dish-brush', qty: -1 }]), 400);
    assert.equal(await tryIt([{ slug: 'dish-brush', qty: 1.5 }]), 400);
    assert.equal(await tryIt([{ slug: 'floor-cleaner', qty: 1 }]), 409);
    assert.equal(await tryIt([{ slug: 'nothing-like-it', qty: 1 }]), 409);
});

test('promos change the price while they run, and the biggest one wins', async () => {
    const promo = { title: 'Clean week', body: '', percent_off: 10, category: null, product_id: null, starts_on: today, ends_on: today, active: true };
    const priceOf = async slug => (await stranger('GET', `products?t=${Math.random()}`)).data.find(p => p.slug === slug);
    const { data: { id } } = await admin('POST', 'promos', promo);
    await admin('POST', 'promos', { ...promo, title: 'Tools', percent_off: 25, category: 'tools' });
    await admin('POST', 'promos', { ...promo, title: 'Later', percent_off: 80, starts_on: '2999-01-01', ends_on: null });
    assert.equal((await priceOf('concentrated-bleach')).price, 3499 - 349);
    assert.deepEqual([(await priceOf('dish-brush')).price, (await priceOf('dish-brush')).was], [1875, 2500]);
    assert.equal((await stranger('GET', 'promos')).data.length, 2);
    const bought = await kofi('POST', 'orders', order(1875, [{ slug: 'dish-brush', qty: 1 }]));
    assert.equal(bought.data.total, 1875);
    await admin('PATCH', `promos?id=${id}`, { ...promo, active: false });
    assert.equal((await priceOf('concentrated-bleach')).was, null);
    assert.equal((await admin('POST', 'promos', { ...promo, ends_on: '2001-01-01' })).status, 400);
});

test('staff can run the shop but not manage people, and disabling them is instant', async () => {
    const { data: { password } } = await admin('POST', 'people', { name: 'Ama', login: 'Ama' });
    assert.equal((await admin('POST', 'people', { name: 'Ama 2', login: 'ama' })).status, 409);
    await ama('POST', 'session', { login: 'ama', password, team: true });
    await ama('PATCH', 'account', { current: password, password: 'ama-password' });
    assert.equal((await ama('GET', 'orders')).status, 200);
    assert.equal((await ama('GET', 'analytics')).status, 200);
    assert.equal((await ama('GET', 'people')).status, 403);
    assert.equal((await ama('GET', 'export?list=orders')).status, 403);
    const people = (await admin('GET', 'people')).data;
    assert.ok(!JSON.stringify(people).includes('password'));
    const { id } = people.find(p => p.login === 'ama');

    await admin('PATCH', `people?id=${id}`, { active: false });
    assert.equal((await ama('GET', 'orders')).status, 401);
    assert.equal((await ama('POST', 'session', { login: 'ama', password: 'ama-password', team: true })).status, 403);
    await admin('PATCH', `people?id=${id}`, { active: true });
    const reset = (await admin('PATCH', `people?id=${id}`, { reset: true })).data.password;
    assert.equal((await ama('POST', 'session', { login: 'ama', password: 'ama-password', team: true })).status, 401);
    assert.equal((await ama('POST', 'session', { login: 'ama', password: reset, team: true })).data.user.mustChange, true);

    const [{ id: boss }] = await query(`select id from users where role = 'admin'`);
    assert.equal((await admin('PATCH', `people?id=${boss}`, { active: false })).status, 404);
});

test('messages arrive, bots are ignored, and photos are checked', async () => {
    assert.equal((await stranger('POST', 'messages', { name: 'Esi', phone: '0201112222', message: '<b>Hi</b>' })).status, 200);
    await stranger('POST', 'messages', { name: 'Bot', phone: '0201112222', message: 'spam', hp_field: 'x' });
    assert.deepEqual((await admin('GET', 'messages')).data.map(m => m.body), ['<b>Hi</b>']);
    assert.equal((await admin('POST', 'image', { data: Buffer.from('<svg onload=alert(1)>').toString('base64') })).status, 400);
    const photo = await readFile(new URL('../assets/images/dish-brush.webp', import.meta.url));
    const { data } = await admin('POST', 'image', { data: photo.toString('base64') });
    const res = await fetch(`${base}/${data.image}`);
    assert.equal(res.headers.get('content-type'), 'image/webp');
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), photo);
    assert.equal((await admin('POST', 'products', { name: 'Mop & Bucket', category: 'tools', price: 9000, image: data.image })).status, 200);
    assert.equal((await admin('PATCH', 'products?id=1', { image: 'https://elsewhere.example/x.png' })).status, 400);
});

test('analytics add up sales, leave out cancelled orders and compare with the time before', async () => {
    await query('delete from orders');
    const brush = await idOf('dish-brush');
    const place = async (ago, status, qty, product = brush, name = 'Dish Brush') => {
        const [{ id }] = await query(
            `insert into orders (request_id, customer_name, phone, address, status, total, created_at)
             values (gen_random_uuid(), 'Kofi', '0241234567', 'Osu', $1, $2, now() - $3::interval) returning id`, [status, qty * 1000, ago]);
        await query('insert into order_items (order_id, product_id, name, price, qty) values ($1, $2, $3, 1000, $4)', [id, product, name, qty]);
    };
    await place('0 days', 'new', 2);
    await place('3 days', 'delivered', 3);
    await place('3 days', 'delivered', 4, null, 'Old Mop');
    await place('3 days', 'cancelled', 50);
    await place('8 days', 'delivered', 1);
    await place('400 days', 'delivered', 5);

    const read = async range => (await admin('GET', `analytics?range=${range}`)).data;
    const week = await read('week');
    assert.deepEqual([week.sales, week.orders, week.sales_before, week.orders_before], [9000, 3, 1000, 1]);
    assert.deepEqual(week.steps.map(s => s.sales), [0, 0, 0, 7000, 0, 0, 2000]);
    assert.equal(week.steps.at(-1).start, new Date().toISOString().slice(0, 10));
    assert.deepEqual(week.products, [{ name: 'Dish Brush', qty: 5, sales: 5000 }, { name: 'Old Mop', qty: 4, sales: 4000 }]);
    assert.deepEqual(week.statuses, { new: 1, delivered: 2, cancelled: 1 });
    for (const [range, steps] of [['month', 30], ['quarter', 13], ['year', 12]]) {
        const result = await read(range);
        assert.equal(result.steps.length, steps, range);
        assert.equal(result.sales, 10000, range);
    }
    assert.equal((await read('year')).sales_before, 5000);
    assert.equal((await admin('GET', 'analytics?range=toString')).status, 400);
});

test('exports are Excel files that keep phone numbers and survive odd text', async () => {
    const signIn = await fetch(`${base}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'felix', password: 'my-own-password', team: true }) });
    const cookie = signIn.headers.get('set-cookie').split(';')[0];
    const { user: { key } } = await signIn.json();
    const download = async list => {
        const res = await fetch(`${base}/api/export?list=${list}`, { headers: { cookie, 'X-Desk-Key': key } });
        assert.equal(res.status, 200, list);
        assert.match(res.headers.get('content-disposition'), new RegExp(`filename="didigood-${list}-${today}.xlsx"`));
        return readExcelFile(Buffer.from(await res.arrayBuffer()));
    };
    await query(`insert into messages (name, phone, body) values ('=1+1', '0201112222', $1)`, ['Tab\u000b & <b>\nnew line 🧼']);
    const [{ data: messages }] = await download('messages');
    assert.deepEqual(messages[0], ['Received', 'Status', 'From', 'Phone', 'Message']);
    assert.deepEqual(messages[1].slice(1), ['New', '=1+1', '0201112222', 'Tab & <b>\nnew line 🧼']);

    const [orders, items] = await download('orders');
    const [{ n }] = await query('select count(*)::int as n from orders');
    assert.equal(orders.data.length, n + 1);
    assert.equal(orders.data[1][4], '0241234567');
    const sum = (rows, column) => rows.slice(1).reduce((total, row) => total + row[column], 0);
    assert.equal(sum(orders.data, 8), sum(items.data, 6));

    assert.equal((await download('customers'))[0].data[1][1], '0241234567');
    const [{ data: products }] = await download('products');
    assert.equal(products.length, (await query('select id from products')).length + 1);
    assert.equal((await admin('GET', 'export?list=toString')).status, 400);
});

test('easy passwords are refused, and the team needs longer ones', async () => {
    const signUp = password => visitor()('POST', 'account', { name: 'Yaw', phone: '0277000111', password });
    for (const easy of ['short', '12345678', '00000000', 'Password123!', 'didigood2026', '0277000111', '0277000111ab']) assert.equal((await signUp(easy)).status, 400, easy);
    assert.equal((await signUp('mangoes7')).status, 200);
    const change = password => admin('PATCH', 'account', { current: 'my-own-password', password });
    assert.equal((await change('mangoes7')).status, 400);
    assert.equal((await change('password2026')).status, 400);
    assert.equal((await change('mangoes-and-soap')).status, 200);
    assert.equal((await admin('PATCH', 'account', { current: 'mangoes-and-soap', password: 'my-own-password' })).status, 200);
});

test('requests sent by other websites are refused', async () => {
    const send = site => fetch(`${base}/api/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': site }, body: JSON.stringify({ name: 'Esi', phone: '0201112222', message: 'Hi' }) });
    assert.equal((await send('cross-site')).status, 403);
    assert.equal((await send('same-origin')).status, 200);
});

test('the admin sees what the team did, and can sign out other devices', async () => {
    const other = visitor();
    await other('POST', 'session', { login: 'felix', password: 'my-own-password', team: true });
    assert.equal((await other('GET', 'orders')).status, 200);
    assert.equal((await admin('DELETE', 'session?others=1')).status, 200);
    assert.equal((await other('GET', 'orders')).status, 401);
    const { data: activity } = await admin('GET', 'activity');
    assert.deepEqual(activity.slice(0, 2).map(a => [a.who, a.what]), [['felix', 'Signed out other devices'], ['felix', 'Signed in']]);
    assert.ok(activity.length <= 20);
    const seen = (await query('select what from activity')).map(a => a.what);
    for (const what of ['Wrong password', 'Added staff member ama', 'Disabled ama', 'Reset the password of ama', 'Exported customers', 'Changed password']) assert.ok(seen.includes(what), what);
    assert.equal((await stranger('GET', 'activity')).status, 401);
    assert.equal((await kofi('GET', 'activity')).status, 403);
    const [{ days }] = await query(`select max(extract(day from s.expires_at - now()))::int as days from sessions s join users u on u.id = s.user_id where u.role <> 'customer'`);
    assert.ok(days <= 1);
    // The live site keeps working if this code arrives before its table does
    await query('alter table activity rename to activity_away');
    assert.deepEqual((await admin('GET', 'activity')).data, []);
    assert.equal((await other('POST', 'session', { login: 'felix', password: 'my-own-password', team: true })).status, 200);
    await query('alter table activity_away rename to activity');
});

test('leaving the dashboard means signing in again', async () => {
    const boss = visitor();
    const signIn = () => boss('POST', 'session', { login: 'felix', password: 'my-own-password', team: true });
    await signIn();
    assert.equal((await boss('GET', 'orders')).status, 200);
    boss.leave();
    assert.equal((await boss('GET', 'session')).data.user.key, undefined);
    for (const path of ['orders', 'messages', 'products?all=1', 'people', 'export?list=customers']) assert.equal((await boss('GET', path)).status, 401, path);
    await signIn();
    assert.equal((await boss('GET', 'orders')).status, 200);
});

test('every script inside a page is one the security rules allow', async () => {
    for (const page of ['', 'products.html', 'account.html', 'admin.html']) {
        const res = await fetch(`${base}/${page}`);
        const rules = res.headers.get('content-security-policy');
        assert.match(rules, /frame-ancestors 'none'/, page);
        for (const [, script] of (await res.text()).matchAll(/<script>(.*?)<\/script>/gs)) {
            const hash = crypto.createHash('sha256').update(script).digest('base64');
            assert.ok(rules.includes(`'sha256-${hash}'`), `${page || 'index.html'} has an inline script that vercel.json doesn't allow. Add 'sha256-${hash}'.`);
        }
    }
});

test('guessing passwords is slowed down, without locking the owner out', async () => {
    const from = (address, password) => fetch(`${base}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Real-IP': address }, body: JSON.stringify({ login: 'felix', password, team: true }) });
    for (let i = 0; i < 10; i++) assert.equal((await from('203.0.113.9', `guess-${i}`)).status, 401);
    assert.equal((await from('203.0.113.9', 'my-own-password')).status, 429);
    assert.equal((await from('203.0.113.10', 'my-own-password')).status, 200);
});
