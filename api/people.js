import { Problem, hashPassword, id, query, readBody, record, requireUser, route, temporaryPassword, text } from '../lib/server.js';

// Admin only: staff and customer accounts. Admin accounts are never changed from here.
export default route({
    async GET(req) {
        await requireUser(req, 'admin');
        return query(
            `select u.id, u.role, u.login, u.name, u.active, u.must_change, u.created_at,
                    u.totp_secret is not null as twofa, count(o.id)::int as orders
             from users u left join orders o on o.user_id = u.id and o.status <> 'cancelled'
             where u.role in ('staff', 'customer') group by u.id order by u.id desc limit 1000`);
    },

    async POST(req) {
        const admin = await requireUser(req, 'admin');
        const body = readBody(req);
        const name = text(body.name, 'Name', 80);
        const login = text(body.login, 'Username', 30).toLowerCase();
        if (!/^[a-z][a-z0-9._-]{2,}$/.test(login)) throw new Problem(400, 'Start the username with a letter and use 3 or more letters, numbers, dots or dashes.');
        const password = temporaryPassword();
        const [user] = await query(
            `insert into users (role, login, name, password, must_change) values ('staff', $1, $2, $3, true)
             on conflict (login) do nothing returning id`, [login, name, await hashPassword(password)]);
        if (!user) throw new Problem(409, 'That username is taken. Try another.');
        await record(req, admin.login, `Added staff member ${login}`);
        return { password };
    },

    async PATCH(req) {
        const admin = await requireUser(req, 'admin');
        const key = id(req.query.id);
        const body = readBody(req);
        const [user] = await query(`select login from users where id = $1 and role in ('staff', 'customer')`, [key]);
        if (!user) throw new Problem(404, 'That account no longer exists.');
        if (body.reset) {
            const password = temporaryPassword();
            await query('update users set password = $2, must_change = true where id = $1', [key, await hashPassword(password)]);
            await query('delete from sessions where user_id = $1', [key]);
            await record(req, admin.login, `Reset the password of ${user.login}`);
            return { password };
        }
        if (body.twofa === false) {
            await query(`update users set totp_secret = null, recovery_codes = '{}' where id = $1`, [key]);
            await record(req, admin.login, `Turned off two-step sign-in for ${user.login}`);
            return;
        }
        if (typeof body.active !== 'boolean') throw new Problem(400, 'Nothing to change.');
        await query('update users set active = $2 where id = $1', [key, body.active]);
        if (!body.active) await query('delete from sessions where user_id = $1', [key]);
        await record(req, admin.login, `${body.active ? 'Enabled' : 'Disabled'} ${user.login}`);
    },
});
