import { Problem, id, query, readBody, record, requireTeam, route, text, whole } from '../lib/server.js';

const CATEGORIES = ['cleaners', 'soaps', 'tools'];
const IMAGE = /^(assets\/images\/[a-z0-9-]+\.webp|api\/image\?id=[0-9a-f-]{36})$/;
const MAX_PRICE = 10_000_00;

/** Checks only the fields that were sent, so the same rules serve adding and editing. */
function fields(body) {
    const out = {};
    if ('name' in body) out.name = text(body.name, 'Name', 80);
    if ('description' in body) out.description = text(body.description, 'Description', 600, { optional: true });
    if ('size' in body) out.size = text(body.size, 'Size', 40, { optional: true });
    if ('category' in body) {
        if (!CATEGORIES.includes(body.category)) throw new Problem(400, 'Choose a category.');
        out.category = body.category;
    }
    if ('price' in body) {
        out.price = body.price === null ? null : whole(body.price, 'Price', 1, MAX_PRICE);
        out.needs_review = false;
    }
    if ('stock' in body) out.stock = body.stock === null ? null : whole(body.stock, 'Stock', 0, 100000);
    if ('image' in body) {
        if (body.image !== '' && !IMAGE.test(body.image)) throw new Problem(400, 'Upload the photo again.');
        out.image = body.image;
    }
    if ('active' in body) out.active = Boolean(body.active);
    return out;
}

async function newSlug(name) {
    const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'product';
    const taken = new Set((await query('select slug from products')).map(p => p.slug));
    let slug = base;
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    return slug;
}

export default route({
    async GET(req, res) {
        if (req.query.all) {
            await requireTeam(req);
            return query('select id, slug, name, description, category, size, price, stock, image, active, needs_review from products order by sort, id');
        }
        const products = await query('select slug, name, description, category, size, pays as price, case when pays < price then price end as was, stock, image from shelf order by sort, id');
        // Vercel's cache answers most visits, so the shop stays quick while the database sleeps
        res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=600');
        return products;
    },

    async POST(req) {
        await requireTeam(req);
        const product = { description: '', size: '', price: null, stock: null, image: '', active: true, ...fields(readBody(req)) };
        if (!product.name) throw new Problem(400, 'Name is missing.');
        if (!product.category) throw new Problem(400, 'Choose a category.');
        const [row] = await query(
            `insert into products (slug, name, description, category, size, price, stock, image, active)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
            [await newSlug(product.name), product.name, product.description, product.category, product.size, product.price, product.stock, product.image, product.active]
        );
        return row;
    },

    async PATCH(req) {
        await requireTeam(req);
        const body = readBody(req);
        const key = id(req.query.id);
        if ('adjust' in body) {
            // Plus and minus buttons send a change, so they never undo an order placed meanwhile
            const by = whole(body.adjust, 'Change', -100000, 100000);
            const [row] = await query('update products set stock = least(100000, greatest(0, coalesce(stock, 0) + $2)) where id = $1 returning stock', [key, by]);
            if (!row) throw new Problem(404, 'That product no longer exists.');
            return row;
        }
        const entries = Object.entries(fields(body));
        if (!entries.length) throw new Problem(400, 'Nothing to change.');
        const [row] = await query(
            `update products set ${entries.map(([name], i) => `${name} = $${i + 2}`).join(', ')} where id = $1 returning id`,
            [key, ...entries.map(([, value]) => value)]
        );
        if (!row) throw new Problem(404, 'That product no longer exists.');
        return row;
    },

    async DELETE(req) {
        const user = await requireTeam(req);
        const [gone] = await query('delete from products where id = $1 returning name', [id(req.query.id)]);
        if (gone) await record(req, user.login, `Deleted the product ${gone.name}`);
    },
});
