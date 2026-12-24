// Runs the site and its API on your computer: DATABASE_URL=... npm run dev
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const { headers } = JSON.parse(await readFile(path.join(root, 'vercel.json')));

export const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
        const api = url.pathname.match(/^\/api\/([a-z]+)$/);
        if (api) {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString();
            Object.defineProperty(req, 'body', { get: () => (raw ? JSON.parse(raw) : undefined) });
            req.query = Object.fromEntries(url.searchParams);
            req.cookies = Object.fromEntries((req.headers.cookie ?? '').split('; ').filter(Boolean).map(c => c.split(/=(.*)/s)));
            res.status = code => { res.statusCode = code; return res; };
            res.json = value => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(value)); };
            const handler = await import(pathToFileURL(path.join(root, 'api', `${api[1]}.js`)));
            return await handler.default(req, res);
        }
        for (const rule of headers) {
            if (new RegExp(`^${rule.source}$`).test(url.pathname)) rule.headers.forEach(h => res.setHeader(h.key, h.value));
        }
        const target = url.pathname.replace(/\/$/, '/index.html');
        const file = path.join(root, path.normalize(decodeURIComponent(target)));
        const body = await readFile(file);
        res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream');
        res.end(body);
    } catch (err) {
        res.statusCode = err.code === 'ENOENT' || err.code === 'ERR_MODULE_NOT_FOUND' ? 404 : 500;
        res.end(res.statusCode === 404 ? 'Not found' : String(err));
    }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const port = process.env.PORT ?? 3000;
    server.listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
}
