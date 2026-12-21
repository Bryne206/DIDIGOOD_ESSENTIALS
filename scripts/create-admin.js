// Creates an admin, or gives an existing one a new temporary password:
//   DATABASE_URL=... node scripts/create-admin.js <username> "<name>"
import { hashPassword, query, temporaryPassword } from '../lib/server.js';

const [login, name] = process.argv.slice(2);
if (!login || !name) {
    console.error('Usage: node scripts/create-admin.js <username> "<name>"');
    process.exit(1);
}
const password = temporaryPassword();
const hash = await hashPassword(password);
await query(
    `insert into users (role, login, name, password, must_change) values ('admin', $1, $2, $3, true)
     on conflict (login) do update set password = excluded.password, must_change = true, active = true, role = 'admin'`,
    [login.toLowerCase(), name, hash]);
await query('delete from sessions where user_id = (select id from users where login = $1)', [login.toLowerCase()]);
console.log(`Username: ${login.toLowerCase()}\nTemporary password: ${password}`);
process.exit(0);
