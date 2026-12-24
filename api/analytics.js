import { Problem, query, requireTeam, route } from '../lib/server.js';

// Each range is a row of equal steps ending today. Ghana keeps UTC all year, so a UTC day is a shop day.
const TODAY = `date_trunc('day', now() at time zone 'utc')`;
const RANGES = {
    week: { from: `${TODAY} - interval '6 days'`, step: '1 day', span: '7 days' },
    month: { from: `${TODAY} - interval '29 days'`, step: '1 day', span: '30 days' },
    quarter: { from: `${TODAY} - interval '90 days'`, step: '7 days', span: '91 days' },
    year: { from: `date_trunc('month', ${TODAY}) - interval '11 months'`, step: '1 month', span: '12 months' },
};

export default route({
    async GET(req) {
        await requireTeam(req);
        const name = req.query.range ?? 'month';
        if (!Object.hasOwn(RANGES, name)) throw new Problem(400, 'Choose a time range.');
        const { from, step, span } = RANGES[name];
        const inRange = column => `${column} at time zone 'utc' >= ${from}`;
        // The time before is cut off at the same point, so half a day is never compared with a whole one
        const before = column => `${column} at time zone 'utc' >= ${from} - interval '${span}' and ${column} <= now() - interval '${span}'`;

        const [steps, [totals], products, statuses] = await Promise.all([
            query(
                `select to_char(s, 'YYYY-MM-DD') as start, count(o.id)::int as orders, coalesce(sum(o.total), 0)::float8 as sales
                 from generate_series(${from}, ${TODAY}, interval '${step}') s
                 left join orders o on o.status <> 'cancelled'
                    and o.created_at at time zone 'utc' >= s and o.created_at at time zone 'utc' < s + interval '${step}'
                 group by s order by s`),
            query(
                `select (select count(*)::int from orders where status <> 'cancelled' and ${before('created_at')}) as orders_before,
                        (select coalesce(sum(total), 0)::float8 from orders where status <> 'cancelled' and ${before('created_at')}) as sales_before,
                        (select count(*)::int from users where role = 'customer' and ${inRange('created_at')}) as customers,
                        (select count(*)::int from users where role = 'customer' and ${before('created_at')}) as customers_before`),
            query(
                `select coalesce(p.name, max(i.name)) as name, sum(i.qty)::int as qty, sum(i.price * i.qty)::float8 as sales
                 from order_items i join orders o on o.id = i.order_id left join products p on p.id = i.product_id
                 where o.status <> 'cancelled' and ${inRange('o.created_at')}
                 group by p.id, case when p.id is null then i.name end
                 order by sales desc, name limit 5`),
            query(`select status, count(*)::int as orders from orders where ${inRange('created_at')} group by status`),
        ]);
        return {
            range: name, steps, products, ...totals,
            orders: steps.reduce((sum, s) => sum + s.orders, 0),
            sales: steps.reduce((sum, s) => sum + s.sales, 0),
            statuses: Object.fromEntries(statuses.map(s => [s.status, s.orders])),
        };
    },
});
