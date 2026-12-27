import { Problem, query, readBody, requireTeam, route } from '../lib/server.js';

const MAX_BYTES = 1_500_000;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The whole file must be a real image, start to end, so nothing extra can be smuggled after it. */
function imageType(bytes) {
    if (bytes.length < 16) return null;
    // WebP: a RIFF container whose stated length matches the file, tagged WEBP.
    if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP'
        && bytes.readUInt32LE(4) === bytes.length - 8) return 'image/webp';
    // PNG: the full 8-byte signature, and the file ends with the IEND chunk.
    if (bytes.subarray(0, 8).equals(PNG_SIGNATURE) && bytes.toString('latin1', bytes.length - 8, bytes.length - 4) === 'IEND') return 'image/png';
    // JPEG: starts with the SOI marker and ends with the EOI marker.
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9) return 'image/jpeg';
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
