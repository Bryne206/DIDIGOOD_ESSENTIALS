import { ghanaNumber, query } from './server.js';

/** Phone numbers can be typed many ways. Usernames are lower case. */
export function asLogin(value) {
    const digits = value.replace(/[\s().-]/g, '');
    if (/^\+?\d{9,15}$/.test(digits)) return ghanaNumber(digits);
    return value.toLowerCase();
}

/** What a signed-in person's own browser gets to know. */
export async function profile(user) {
    const [last] = await query('select phone, address from orders where user_id = $1 order by id desc limit 1', [user.id]);
    return {
        name: user.name,
        login: user.login,
        role: user.role,
        mustChange: user.must_change,
        twofa: Boolean(user.totp_secret ?? user.two_factor),
        phone: last?.phone ?? (user.role === 'customer' ? user.login : ''),
        address: last?.address ?? '',
    };
}
