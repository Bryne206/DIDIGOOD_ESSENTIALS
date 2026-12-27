import { Problem, passwordMatches, query, readBody, record, requireTeam, route } from '../lib/server.js';
import { newRecoveryCodes, newSecret, otpauth, verifyTotp } from '../lib/totp.js';

// Two-step sign-in for the signed-in team member's own account.
export default route({
    async GET(req) {
        const user = await requireTeam(req);
        const [row] = await query(
            `select totp_secret is not null as on, coalesce(array_length(recovery_codes, 1), 0) as recovery_left
             from users where id = $1`, [user.id]);
        return { on: row.on, recoveryLeft: row.recovery_left };
    },

    async POST(req) {
        const user = await requireTeam(req);
        const body = readBody(req);

        // Step one of turning it on: a fresh secret to show as a QR code. It is saved only once a
        // code from the app proves the phone has it, so a half-finished setup can't lock anyone out.
        if (body.action === 'setup') {
            const secret = newSecret();
            const url = otpauth(secret, user.login);
            const QRCode = (await import('qrcode')).default;
            return { secret, otpauth: url, qr: await QRCode.toDataURL(url, { margin: 1, width: 232 }) };
        }

        // Everything else asks for the password again, so an unattended open page can't change it.
        const [{ password }] = await query('select password from users where id = $1', [user.id]);
        if (!await passwordMatches(String(body.password ?? ''), password)) throw new Problem(403, 'Your password isn’t right.');

        if (body.action === 'enable') {
            const secret = String(body.secret ?? '');
            if (!verifyTotp(secret, body.code)) throw new Problem(400, 'That code didn’t match. Check the time on your phone, then try the current code.');
            const { codes, hashes } = newRecoveryCodes();
            await query('update users set totp_secret = $2, recovery_codes = $3 where id = $1', [user.id, secret, hashes]);
            await record(req, user.login, 'Turned on two-step sign-in');
            return { codes };
        }

        if (body.action === 'recovery') {
            const [{ totp_secret }] = await query('select totp_secret from users where id = $1', [user.id]);
            if (!totp_secret) throw new Problem(400, 'Turn on two-step sign-in first.');
            if (!verifyTotp(totp_secret, body.code)) throw new Problem(400, 'That code didn’t match.');
            const { codes, hashes } = newRecoveryCodes();
            await query('update users set recovery_codes = $2 where id = $1', [user.id, hashes]);
            await record(req, user.login, 'Made new recovery codes');
            return { codes };
        }

        if (body.action === 'disable') {
            await query(`update users set totp_secret = null, recovery_codes = '{}' where id = $1`, [user.id]);
            await record(req, user.login, 'Turned off two-step sign-in');
            return { on: false };
        }

        throw new Problem(400, 'Nothing to do.');
    },
});
