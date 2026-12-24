import { query, requireUser, route } from '../lib/server.js';

// Admin only: sign-ins and sensitive changes by the team, newest first
export default route({
    async GET(req) {
        await requireUser(req, 'admin');
        const [{ ready }] = await query(`select to_regclass('activity') is not null as ready`);
        return ready ? query('select who, what, device, at from activity order by id desc limit 20') : [];
    },
});
