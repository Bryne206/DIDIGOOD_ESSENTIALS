import crypto from 'node:crypto';

/* Two-step sign-in. TOTP as in RFC 6238: a 6-digit code from the person's authenticator
   app, changing every 30 seconds, checked with HMAC-SHA1. No extra libraries needed. */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // base32, what authenticator apps read
const DIGITS = 6;
const STEP = 30;

/** A fresh shared secret: 20 random bytes written as base32. */
export function newSecret() {
    let bits = '';
    for (const b of crypto.randomBytes(20)) bits += b.toString(2).padStart(8, '0');
    let out = '';
    for (let i = 0; i + 5 <= bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5), 2)];
    return out;
}

function decode(secret) {
    const clean = secret.replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
    let bits = '';
    for (const ch of clean) {
        const value = ALPHABET.indexOf(ch);
        if (value < 0) throw new Error('bad secret');
        bits += value.toString(2).padStart(5, '0');
    }
    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
    return Buffer.from(bytes);
}

function codeAt(secret, counter) {
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac('sha1', decode(secret)).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const binary = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
    return (binary % 10 ** DIGITS).toString().padStart(DIGITS, '0');
}

/** True if `token` is the code now, allowing one step of clock drift either way. */
export function verifyTotp(secret, token) {
    const given = String(token ?? '').replace(/\s/g, '');
    if (!/^\d{6}$/.test(given)) return false;
    const now = Math.floor(Date.now() / 1000 / STEP);
    return [-1, 0, 1].some(drift => crypto.timingSafeEqual(Buffer.from(codeAt(secret, now + drift)), Buffer.from(given)));
}

/** The otpauth:// link an authenticator app reads from the setup QR code. */
export function otpauth(secret, login) {
    const issuer = 'DidiGood Essentials';
    return `otpauth://totp/${encodeURIComponent(`${issuer}:${login}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=${DIGITS}&period=${STEP}`;
}

/* Recovery codes: shown once, so a lost phone can't lock anyone out. Only their hashes are kept,
   so a glimpse of the database doesn't hand them over. They are long and random, so a plain
   sha256 is enough (no slow hash needed). */

const CODE_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o or 1/l, easy to write down
const canonical = code => code.toLowerCase().replace(/[^a-z0-9]/g, '');
export const recoveryHash = code => crypto.createHash('sha256').update(canonical(code)).digest('hex');

export function newRecoveryCodes(count = 10) {
    const part = () => Array.from({ length: 5 }, () => CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)]).join('');
    const codes = Array.from({ length: count }, () => `${part()}-${part()}`);
    return { codes, hashes: codes.map(recoveryHash) };
}
