import { Problem, id, query, readBody, record, requireTeam, route, text, whole } from '../lib/server.js';

function date(value, label) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) throw new Problem(400, `Choose a ${label}.`);
    return value;
}

function values(body) {
    const starts = date(body.starts_on, 'start date');
    const ends = body.ends_on ? date(body.ends_on, 'last day') : null;
    if (ends && ends < starts) throw new Problem(400, 'The last day is before the start date.');
    if (body.category && !['cleaners', 'soaps', 'tools'].includes(body.category)) throw new Problem(400, 'Choose what the promo covers.');
    return [
        text(body.title, 'Title', 60),
        text(body.body, 'Details', 240, { optional: true }),
        body.percent_off === null ? null : whole(body.percent_off, 'Discount', 1, 90),
        body.category || null,
        body.product_id ? id(body.product_id) : null,
        starts, ends, Boolean(body.active),
    ];
}

const COLUMNS = `p.id, p.title, p.body, p.percent_off, p.category, p.product_id, p.starts_on::text, p.ends_on::text`;

export default route({
    async GET(req, res) {
        if (req.query.all) {
            await requireTeam(req);
            return query(`select ${COLUMNS}, p.active, exists (select from live_promos l where l.id = p.id) as live from promos p order by p.id desc`);
        }
        const promos = await query(
            `select ${COLUMNS}, s.slug, s.name as product, s.image from live_promos p left join shelf s on s.id = p.product_id
             where p.product_id is null or s.id is not null order by p.percent_off desc nulls last, p.id desc limit 6`);
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=600');
        return promos;
    },

    async POST(req) {
        await requireTeam(req);
        const [row] = await query(
            `insert into promos (title, body, percent_off, category, product_id, starts_on, ends_on, active)
             values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`, values(readBody(req)));
        return row;
    },

    async PATCH(req) {
        await requireTeam(req);
        const key = id(req.query.id);
        await query(
            `update promos set title = $1, body = $2, percent_off = $3, category = $4, product_id = $5, starts_on = $6, ends_on = $7, active = $8
             where id = $9`, [...values(readBody(req)), key]);
    },

    async DELETE(req) {
        const user = await requireTeam(req);
        const [gone] = await query('delete from promos where id = $1 returning title', [id(req.query.id)]);
        if (gone) await record(req, user.login, `Deleted the promo ${gone.title}`);
    },
});
