import { Problem, id, limit, phone, query, readBody, record, requireTeam, route, text } from '../lib/server.js';

export default route({
    async GET(req) {
        await requireTeam(req);
        return query('select id, name, phone, body, status, created_at from messages order by id desc limit 500');
    },

    async POST(req) {
        const body = readBody(req);
        if (body.hp_field) return; // hidden field that only bots fill in
        const values = [text(body.name, 'Name', 80), phone(body.phone), text(body.message, 'Message', 2000)];
        await limit(req, 'message', 15);
        await query('insert into messages (name, phone, body) values ($1, $2, $3)', values);
    },

    async PATCH(req) {
        await requireTeam(req);
        const { status } = readBody(req);
        if (!['new', 'replied'].includes(status)) throw new Problem(400, 'Choose a status.');
        await query('update messages set status = $2 where id = $1', [id(req.query.id), status]);
    },

    async DELETE(req) {
        const user = await requireTeam(req);
        const [gone] = await query('delete from messages where id = $1 returning name', [id(req.query.id)]);
        if (gone) await record(req, user.login, `Deleted a message from ${gone.name}`);
    },
});
