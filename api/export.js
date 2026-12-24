import writeExcelFile from 'write-excel-file/node';
import { Problem, query, record, requireUser, route } from '../lib/server.js';

const STATUS = { new: 'New', confirmed: 'Confirmed', delivered: 'Delivered', cancelled: 'Cancelled', replied: 'Replied' };
const CATEGORIES = { cleaners: 'Cleaners', soaps: 'Soaps and laundry', tools: 'Tools' };

/* How a value is written. Text stays text, so 024... keeps its zero and nothing a customer types runs as a formula. */

// Characters a spreadsheet file can't hold. One of them would stop the whole file from opening.
const UNREADABLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const words = value => value ? { type: String, value: value.replace(UNREADABLE, ''), wrap: true, alignVertical: 'top' } : null;
const count = value => value === null ? null : { type: Number, value, alignVertical: 'top' };
const number = value => ({ ...count(value), align: 'left' }); // an order's number is a name, not an amount
const cedis = pesewas => pesewas === null ? null : { type: Number, value: pesewas / 100, format: '#,##0.00', alignVertical: 'top' };
const time = value => ({ type: Date, value, format: 'd mmm yyyy hh:mm', align: 'left', alignVertical: 'top' }); // UTC, which is Ghana's time

/** Columns are written as [name, width, cell]. */
const sheet = (name, rows, columns) => ({
    sheet: name,
    stickyRowsCount: 1,
    columns: columns.map(([, width]) => ({ width })),
    data: [columns.map(([title]) => ({ value: title, fontWeight: 'bold' })), ...rows.map(row => columns.map(([, , cell]) => cell(row)))],
});

const EXPORTS = {
    async orders() {
        // One query, so an order placed meanwhile can't be on one sheet and missing from the other
        const orders = await query(
            `select o.id, o.customer_name, o.phone, o.address, o.note, o.status, o.total, o.created_at,
                    json_agg(json_build_object('name', i.name, 'price', i.price, 'qty', i.qty) order by i.id) as items
             from orders o join order_items i on i.order_id = o.id
             group by o.id order by o.id desc`);
        return [
            sheet('Orders', orders, [
                ['Order', 10, o => number(o.id)],
                ['Placed', 20, o => time(o.created_at)],
                ['Status', 12, o => words(STATUS[o.status])],
                ['Customer', 24, o => words(o.customer_name)],
                ['Phone', 16, o => words(o.phone)],
                ['Address', 36, o => words(o.address)],
                ['Note', 30, o => words(o.note)],
                ['Items', 44, o => words(o.items.map(i => `${i.qty} × ${i.name}`).join('\n'))],
                ['Total (GH₵)', 14, o => cedis(o.total)],
            ]),
            sheet('Items', orders.flatMap(o => o.items.map(i => ({ ...i, order: o }))), [
                ['Order', 10, i => number(i.order.id)],
                ['Placed', 20, i => time(i.order.created_at)],
                ['Status', 12, i => words(STATUS[i.order.status])],
                ['Product', 40, i => words(i.name)],
                ['Quantity', 10, i => count(i.qty)],
                ['Price (GH₵)', 14, i => cedis(i.price)],
                ['Amount (GH₵)', 14, i => cedis(i.price * i.qty)],
            ]),
        ];
    },

    async products() {
        const products = await query('select name, description, category, size, price, stock, active, needs_review from products order by sort, id');
        return [sheet('Products', products, [
            ['Product', 32, p => words(p.name)],
            ['Category', 20, p => words(CATEGORIES[p.category])],
            ['Size', 14, p => words(p.size)],
            ['Price (GH₵)', 14, p => cedis(p.price)],
            ['Price estimated', 16, p => words(p.needs_review ? 'Yes' : 'No')],
            ['In stock', 12, p => p.stock === null ? words('Not counted') : count(p.stock)],
            ['In the shop', 12, p => words(p.active ? 'Yes' : 'Hidden')],
            ['Description', 60, p => words(p.description)],
        ])];
    },

    async messages() {
        const messages = await query('select name, phone, body, status, created_at from messages order by id desc');
        return [sheet('Messages', messages, [
            ['Received', 20, m => time(m.created_at)],
            ['Status', 12, m => words(STATUS[m.status])],
            ['From', 24, m => words(m.name)],
            ['Phone', 16, m => words(m.phone)],
            ['Message', 70, m => words(m.body)],
        ])];
    },

    async customers() {
        const customers = await query(
            `select u.name, u.login, u.active, u.created_at, count(o.id)::int as orders, coalesce(sum(o.total), 0)::float8 as spent
             from users u left join orders o on o.user_id = u.id and o.status <> 'cancelled'
             where u.role = 'customer' group by u.id order by u.id desc`);
        return [sheet('Customers', customers, [
            ['Name', 28, c => words(c.name)],
            ['Phone', 16, c => words(c.login)],
            ['Joined', 20, c => time(c.created_at)],
            ['Orders', 10, c => count(c.orders)],
            ['Ordered (GH₵)', 16, c => cedis(c.spent)],
            ['Account', 12, c => words(c.active ? 'Active' : 'Disabled')],
        ])];
    },
};

// Admin only: a file holds every customer's phone number and address, and it leaves the dashboard.
export default route({
    async GET(req, res) {
        const admin = await requireUser(req, 'admin');
        const { list } = req.query;
        if (!Object.hasOwn(EXPORTS, list ?? '')) throw new Problem(400, 'Choose what to export.');
        const file = await writeExcelFile(await EXPORTS[list](), { fontFamily: 'Calibri', fontSize: 11 }).toBuffer();
        await record(req, admin.login, `Exported ${list}`);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="didigood-${list}-${new Date().toISOString().slice(0, 10)}.xlsx"`);
        res.status(200).end(file);
    },
});
