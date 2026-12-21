import { Problem, id, limit, phone, query, readBody, requireTeam, requireUser, route, text, transaction, whole } from '../lib/server.js';

const STATUSES = ['new', 'confirmed', 'delivered', 'cancelled'];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function basket(items) {
    if (!Array.isArray(items) || !items.length) throw new Problem(400, 'Your basket is empty.');
    if (items.length > 50) throw new Problem(400, 'That’s too many different products for one order.');
    const wanted = new Map();
    for (const item of items) {
        const slug = text(item?.slug, 'Product', 100);
        if (wanted.has(slug)) throw new Problem(400, 'A product is in the basket twice.');
        wanted.set(slug, whole(item.qty, 'Quantity', 1, 99));
    }
    return wanted;
}

export default route({
    async GET(req) {
        await requireTeam(req);
        return query(
            `select o.id, o.customer_name, o.phone, o.address, o.note, o.status, o.total, o.created_at,
                    json_agg(json_build_object('name', i.name, 'price', i.price, 'qty', i.qty) order by i.id) as items
             from orders o join order_items i on i.order_id = o.id
             group by o.id order by o.id desc limit 500`
        );
    },

    async POST(req) {
        const user = await requireUser(req);
        const body = readBody(req);
        const wanted = basket(body.items);
        const customer = [user.id, user.name, phone(body.phone), text(body.address, 'Delivery address', 300), text(body.note, 'Note', 500, { optional: true })];
        if (!UUID.test(body.requestId ?? '')) throw new Problem(400, 'Reload the page and try again.');
        await limit(req, 'order', 20);

        return transaction(async run => {
            // Rows are locked in id order, so two orders at once can't sell the same bottle or deadlock
            const slugs = [[...wanted.keys()]];
            await run('select id from products where slug = any($1) order by id for update', slugs);
            const products = await run('select id, slug, name, size, pays as price, stock from shelf where slug = any($1) order by id', slugs);
            const [earlier] = await run('select id, total from orders where request_id = $1 and user_id = $2', [body.requestId, user.id]);
            if (earlier) return earlier;

            if (products.length < wanted.size) throw new Problem(409, 'Something in your basket is no longer sold. Remove it and try again.');
            let total = 0;
            for (const p of products) {
                p.qty = wanted.get(p.slug);
                if (p.price === null) throw new Problem(409, `${p.name} has no set price. Send us a message to order it.`);
                if (p.stock !== null && p.stock < p.qty) {
                    throw new Problem(409, p.stock ? `Only ${p.stock} of ${p.name} left. Lower the quantity and try again.` : `${p.name} is sold out. Remove it and try again.`);
                }
                total += p.price * p.qty;
            }
            // The customer agreed to the total on screen, so never charge a different one silently
            if (body.total !== total) throw new Problem(409, 'Prices have changed since you opened the page. Check the new total and place the order again.');

            const [order] = await run(
                `insert into orders (request_id, user_id, customer_name, phone, address, note, total)
                 values ($1, $2, $3, $4, $5, $6, $7) returning id, total`,
                [body.requestId, ...customer, total]
            );
            for (const p of products) {
                await run('insert into order_items (order_id, product_id, name, price, qty, counted) values ($1, $2, $3, $4, $5, $6)',
                    [order.id, p.id, p.size ? `${p.name}, ${p.size.toLowerCase()}` : p.name, p.price, p.qty, p.stock !== null]);
                await run('update products set stock = stock - $2 where id = $1 and stock is not null', [p.id, p.qty]);
            }
            return order;
        });
    },

    async PATCH(req) {
        await requireTeam(req);
        const { status } = readBody(req);
        if (!STATUSES.includes(status)) throw new Problem(400, 'Choose a status.');
        const key = id(req.query.id);
        await transaction(async run => {
            const [order] = await run('select status from orders where id = $1 for update', [key]);
            if (!order) throw new Problem(404, 'That order no longer exists.');
            if (order.status === status) return;
            const items = await run('select id, product_id, name, qty, counted from order_items where order_id = $1 order by product_id', [key]);

            if (status === 'cancelled') {
                for (const item of items.filter(i => i.counted)) {
                    await run('update products set stock = stock + $2 where id = $1 and stock is not null', [item.product_id, item.qty]);
                }
                await run('update order_items set counted = false where order_id = $1', [key]);
            } else if (order.status === 'cancelled') {
                for (const item of items) {
                    const [product] = await run('select stock from products where id = $1 for update', [item.product_id]);
                    if (!product || product.stock === null) continue;
                    if (product.stock < item.qty) throw new Problem(409, `Only ${product.stock} of ${item.name} left, so this order can’t be reopened.`);
                    await run('update products set stock = stock - $2 where id = $1', [item.product_id, item.qty]);
                    await run('update order_items set counted = true where id = $1', [item.id]);
                }
            }
            await run('update orders set status = $2, updated_at = now() where id = $1', [key, status]);
        });
    },
});
