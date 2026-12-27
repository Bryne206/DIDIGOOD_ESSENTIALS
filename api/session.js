import { Problem, address, currentUser, endOtherSessions, endSession, forgetTries, limit, passwordMatches, query, readBody, record, requireUser, route, startSession, text } from '../lib/server.js';
import { asLogin, profile } from '../lib/people.js';
import { recoveryHash, verifyTotp } from '../lib/totp.js';

/** A valid recovery code is used up, so each one works only once. */
async function usedRecoveryCode(user, code) {
    const hash = recoveryHash(code);
    if (!user.recovery_codes?.includes(hash)) return false;
    await query('update users set recovery_codes = array_remove(recovery_codes, $2) where id = $1', [user.id, hash]);
    return true;
}

export default route({
    async GET(req) {
        const user = await currentUser(req);
        return { user: user && await profile(user) };
    },

    async POST(req, res) {
        const body = readBody(req);
        const login = asLogin(text(body.login, 'Phone number', 80));
        await limit(req, 'sign-in', 40);
        // Few tries from one place. Many from everywhere together, so a stranger can't easily lock the owner out.
        const here = `${login} ${address(req)}`;
        await limit(req, 'sign-in-account', 10, here);
        await limit(req, 'sign-in-anywhere', 100, login);
        const [user] = await query('select id, role, login, name, must_change, active, password, totp_secret, recovery_codes from users where login = $1', [login]);
        if (!await passwordMatches(String(body.password ?? ''), user?.password)) {
            if (user && user.role !== 'customer') await record(req, user.login, 'Wrong password');
            throw new Problem(401, body.team ? 'That username or password isn’t right.' : 'That phone number or password isn’t right.');
        }
        if (!user.active) throw new Problem(403, 'This account has been switched off. Send us a message if you think that’s a mistake.');
        if (body.team && user.role === 'customer') throw new Problem(403, 'This account can’t open the dashboard.');
        // Second step for accounts that turned it on. The password was right, so now ask for the code.
        if (user.totp_secret) {
            const code = String(body.code ?? '').trim();
            if (!code) return { twofa: true };
            if (!verifyTotp(user.totp_secret, code) && !await usedRecoveryCode(user, code)) {
                if (user.role !== 'customer') await record(req, user.login, 'Wrong two-step code');
                throw new Problem(401, 'That code didn’t match. Open your authenticator app for the current one, or use a recovery code.');
            }
        }
        await forgetTries('sign-in-account', here);
        await endSession(req, res);
        const session = await startSession(req, res, user);
        if (user.role !== 'customer') await record(req, user.login, 'Signed in');
        return { user: { ...await profile(user), ...session } };
    },

    // Sign out here, or with ?others=1 everywhere but here
    async DELETE(req, res) {
        if (!req.query.others) return endSession(req, res);
        const user = await requireUser(req);
        await endOtherSessions(req, user.id);
        if (user.role !== 'customer') await record(req, user.login, 'Signed out other devices');
    },
});
