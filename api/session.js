import { Problem, currentUser, endSession, limit, passwordMatches, query, readBody, route, startSession, text } from '../lib/server.js';
import { asLogin, profile } from '../lib/people.js';

export default route({
    async GET(req) {
        const user = await currentUser(req);
        return { user: user && await profile(user) };
    },

    async POST(req, res) {
        const body = readBody(req);
        const login = asLogin(text(body.login, 'Phone number', 80));
        await limit(req, 'sign-in', 40);
        await limit(req, 'sign-in-account', 30, login);
        const [user] = await query('select id, role, login, name, must_change, active, password from users where login = $1', [login]);
        if (!await passwordMatches(String(body.password ?? ''), user?.password)) {
            throw new Problem(401, body.team ? 'That username or password isn’t right.' : 'That phone number or password isn’t right.');
        }
        if (!user.active) throw new Problem(403, 'This account has been switched off. Send us a message if you think that’s a mistake.');
        if (body.team && user.role === 'customer') throw new Problem(403, 'This account can’t open the dashboard.');
        await startSession(req, res, user.id);
        return { user: await profile(user) };
    },

    DELETE: (req, res) => endSession(req, res),
});
