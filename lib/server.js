import crypto from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';

let pool;
function db() {
    if (!process.env.DATABASE_URL) throw new Problem(503, 'The shop isn’t connected to its database yet.');
    if (!pool) {
        pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 5000 });
        pool.on('error', err => console.error('Idle database connection failed', err));
    }
    return pool;
}

export const query = async (text, values) => (await db().query(text, values)).rows;

export async function transaction(work) {
    const client = await db().connect();
    try {
        await client.query('begin');
        const result = await work(async (text, values) => (await client.query(text, values)).rows);
        await client.query('commit');
        return result;
    } catch (err) {
        await client.query('rollback').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

/** An error whose message is safe to show to the visitor. */
export class Problem extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

/** Turns { GET, POST, ... } into a Vercel function. Whatever a method returns is sent as JSON. */
export const route = methods => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
        const method = methods[req.method];
        if (!method) throw new Problem(405, 'Method not allowed.');
        if (req.method !== 'GET' && !/^application\/json\b/.test(req.headers['content-type'] ?? '')) {
            throw new Problem(415, 'Send JSON.');
        }
        const result = await method(req, res);
        if (!res.writableEnded) res.status(200).json(result ?? { ok: true });
    } catch (err) {
        if (!(err instanceof Problem)) console.error(err);
        res.setHeader('Cache-Control', 'no-store');
        res.status(err.status ?? 500).json({ error: err instanceof Problem ? err.message : 'Something went wrong on our side. Please try again.' });
    }
};

/* Input checks */

export function readBody(req) {
    let body;
    try { body = req.body; } catch { /* Vercel throws here on malformed JSON */ }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Problem(400, 'That request couldn’t be read.');
    return body;
}

export function text(value, label, max, { optional = false } = {}) {
    const clean = typeof value === 'string' ? value.replaceAll('\0', '').trim() : '';
    if (!clean && !optional) throw new Problem(400, `${label} is missing.`);
    if (clean.length > max) throw new Problem(400, `${label} is too long. Keep it under ${max} characters.`);
    return clean;
}

/** One spelling per Ghana number (+233 24..., 233 24... and 024... are the same), because it is also the login. */
export const ghanaNumber = digits => digits.replace(/^(\+|00)?233(?=\d{9}$)/, '0');

export function phone(value) {
    const clean = text(value, 'Phone number', 40).replace(/[\s().-]/g, '');
    if (!/^\+?\d{9,15}$/.test(clean)) throw new Problem(400, 'Check the phone number. It should look like 024 123 4567.');
    return ghanaNumber(clean);
}

export function whole(value, label, min, max) {
    if (!Number.isInteger(value) || value < min || value > max) throw new Problem(400, `${label} must be a whole number from ${min} to ${max}.`);
    return value;
}

export function id(value) {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 2147483647) throw new Problem(400, 'That id isn’t valid.');
    return n;
}

/* Passwords */

const scrypt = promisify(crypto.scrypt);
const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');

export async function hashPassword(password) {
    const salt = crypto.randomBytes(16);
    return `${salt.toString('base64')}.${(await scrypt(password, salt, 32)).toString('base64')}`;
}

export async function passwordMatches(password, stored) {
    // An unknown login still costs a full hash, so timing doesn't reveal who has an account
    const [salt, hash] = (stored ?? `${'A'.repeat(22)}==.${'A'.repeat(43)}=`).split('.').map(part => Buffer.from(part, 'base64'));
    const matches = crypto.timingSafeEqual(await scrypt(password, salt, 32), hash);
    return matches && Boolean(stored);
}

export function newPassword(value) {
    if (typeof value !== 'string' || value.length < 8) throw new Problem(400, 'Use a password of 8 characters or more.');
    if (value.length > 200) throw new Problem(400, 'That password is too long.');
    return value;
}

/** Easy to read out over the phone: no 0/o or 1/l. Replaced at the first sign-in. */
export function temporaryPassword() {
    const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
    const pick = () => Array.from({ length: 4 }, () => letters[crypto.randomInt(letters.length)]).join('');
    return `${pick()}-${pick()}-${pick()}`;
}

/* Sessions: a random token in a cookie, looked up on every request so disabling someone is instant */

const COOKIE = 'didigood_session';
const DAYS = 30;

function setCookie(req, res, value, maxAge) {
    const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host ?? '');
    res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${local ? '' : '; Secure'}`);
}

export async function startSession(req, res, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    await query('delete from sessions where expires_at < now()');
    await query(`insert into sessions (token, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`, [sha256(token), userId, DAYS]);
    setCookie(req, res, token, DAYS * 24 * 60 * 60);
}

export async function endSession(req, res) {
    const token = req.cookies?.[COOKIE];
    if (token) await query('delete from sessions where token = $1', [sha256(token)]);
    setCookie(req, res, '', 0);
}

export async function currentUser(req) {
    const token = req.cookies?.[COOKIE];
    if (!token) return null;
    const [user] = await query(
        `select u.id, u.role, u.login, u.name, u.must_change from sessions s join users u on u.id = s.user_id
         where s.token = $1 and s.expires_at > now() and u.active`, [sha256(token)]);
    return user ?? null;
}

/** requireUser(req) for any account, requireUser(req, 'staff', 'admin') for the dashboard. */
export async function requireUser(req, ...roles) {
    const user = await currentUser(req);
    if (!user) throw new Problem(401, 'Sign in to continue.');
    if (roles.length && !roles.includes(user.role)) throw new Problem(403, 'Your account can’t do that.');
    if (user.must_change) throw new Problem(403, 'Choose your own password first.');
    return user;
}
export const requireTeam = req => requireUser(req, 'staff', 'admin');

/* Rate limit, counted per visitor over 15 minutes */

/** Pass `who` to count per account instead of per internet address. */
export async function limit(req, kind, max, who = req.headers['x-real-ip'] ?? req.socket?.remoteAddress ?? 'unknown') {
    const visitor = sha256(`${who}:${process.env.DATABASE_URL}`);
    await query(`delete from attempts where at < now() - interval '15 minutes'`);
    await query('insert into attempts (kind, visitor) values ($1, $2)', [kind, visitor]);
    const [{ n }] = await query('select count(*)::int as n from attempts where kind = $1 and visitor = $2', [kind, visitor]);
    if (n > max) throw new Problem(429, 'Too many tries. Please wait 15 minutes and try again.');
}
