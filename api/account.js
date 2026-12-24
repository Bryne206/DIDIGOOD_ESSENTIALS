import { Problem, currentUser, hashPassword, limit, newPassword, passwordMatches, phone, query, readBody, record, requireUser, route, startSession, text } from '../lib/server.js';
import { profile } from '../lib/people.js';

export default route({
    // The signed-in customer's own orders
    async GET(req) {
        const user = await requireUser(req);
        return query(
            `select o.id, o.status, o.total, o.created_at,
                    json_agg(json_build_object('name', i.name, 'price', i.price, 'qty', i.qty) order by i.id) as items
             from orders o join order_items i on i.order_id = o.id
             where o.user_id = $1 group by o.id order by o.id desc limit 100`, [user.id]);
    },

    // Create a customer account
    async POST(req, res) {
        const body = readBody(req);
        const name = text(body.name, 'Name', 80);
        const login = phone(body.phone);
        const password = newPassword(body.password, { login, role: 'customer' });
        await limit(req, 'sign-up', 20);
        const [user] = await query(
            `insert into users (role, login, name, password) values ('customer', $1, $2, $3)
             on conflict (login) do nothing returning id, role, login, name, must_change`,
            [login, name, await hashPassword(password)]);
        if (!user) throw new Problem(409, 'That phone number already has an account. Sign in instead.');
        await startSession(req, res, user);
        return { user: await profile(user) };
    },

    // Change your own password. Every other device is signed out.
    async PATCH(req, res) {
        const user = await currentUser(req);
        if (!user) throw new Problem(401, 'Sign in to continue.');
        const body = readBody(req);
        const password = newPassword(body.password, user);
        await limit(req, 'change-password', 10, `user ${user.id}`);
        const [{ password: stored }] = await query('select password from users where id = $1', [user.id]);
        if (!await passwordMatches(String(body.current ?? ''), stored)) throw new Problem(403, 'Your current password isn’t right.');
        if (body.current === password) throw new Problem(400, 'Choose a password you haven’t just used.');
        await query('update users set password = $2, must_change = false where id = $1', [user.id, await hashPassword(password)]);
        await query('delete from sessions where user_id = $1', [user.id]);
        const session = await startSession(req, res, user);
        if (user.role !== 'customer') await record(req, user.login, 'Changed password');
        return { user: { ...await profile({ ...user, must_change: false }), ...session } };
    },
});
