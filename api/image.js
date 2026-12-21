import { Problem, query, readBody, requireTeam, route } from '../lib/server.js';

const MAX_BYTES = 1_500_000;

function imageType(bytes) {
    if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
    if (bytes.toString('latin1', 1, 4) === 'PNG') return 'image/png';
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
    return null;
}

export default route({
    async GET(req, res) {
        if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(req.query.id ?? '')) throw new Problem(404, 'No such image.');
        const [image] = await query('select type, data from images where id = $1', [req.query.id]);
        if (!image) throw new Problem(404, 'No such image.');
        res.setHeader('Content-Type', image.type);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.status(200).end(image.data);
    },

    async POST(req) {
        await requireTeam(req);
        const { data } = readBody(req);
        const bytes = Buffer.from(typeof data === 'string' ? data : '', 'base64');
        const type = imageType(bytes);
        if (!type) throw new Problem(400, 'Use a JPG, PNG or WebP photo.');
        if (bytes.length > MAX_BYTES) throw new Problem(400, 'That photo is too large.');
        const [{ id }] = await query('insert into images (type, data) values ($1, $2) returning id', [type, bytes]);
        return { image: `api/image?id=${id}` };
    },
});
