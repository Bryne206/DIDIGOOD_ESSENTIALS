-- Tables behind the shop and the dashboard. Prices are in pesewas (GH₵ 1 = 100).

create table products (
    id serial primary key,
    slug text not null unique,
    name text not null,
    description text not null default '',
    category text not null check (category in ('cleaners', 'soaps', 'tools')),
    size text not null default '',
    price integer check (price > 0),              -- null: customers ask for the price
    stock integer check (stock >= 0),             -- null: not counted, always available
    image text not null default '',
    active boolean not null default true,         -- false: hidden from the shop
    needs_review boolean not null default false,  -- true: price is an estimate to confirm
    sort integer not null default 100,
    created_at timestamptz not null default now()
);

create table users (
    id serial primary key,
    role text not null check (role in ('customer', 'staff', 'admin')),
    login text not null unique,                   -- customers: phone number. Team: username.
    name text not null,
    password text not null,                       -- salted scrypt hash
    must_change boolean not null default false,   -- signed in with a temporary password
    active boolean not null default true,
    totp_secret text,                             -- two-step sign-in secret (team only). null: off
    recovery_codes text[] not null default '{}',  -- sha256 of each one-time recovery code
    created_at timestamptz not null default now()
);

create table sessions (
    token text primary key,                       -- sha256 of the cookie, never the cookie itself
    user_id integer not null references users on delete cascade,
    expires_at timestamptz not null
);
create index sessions_user_id on sessions (user_id);

create table promos (
    id serial primary key,
    title text not null,
    body text not null default '',
    percent_off integer check (percent_off between 1 and 90),  -- null: an announcement only
    category text check (category in ('cleaners', 'soaps', 'tools')),
    product_id integer references products on delete cascade,
    starts_on date not null default current_date,
    ends_on date,                                 -- last day, included. null: until switched off
    active boolean not null default true,
    created_at timestamptz not null default now(),
    check (category is null or product_id is null) -- neither: the whole shop
);

create view live_promos as
select * from promos
where active and starts_on <= current_date and (ends_on is null or ends_on >= current_date);

-- What the shop shows and charges. When promos overlap, the biggest discount wins.
create view shelf as
select p.*, p.price - p.price * best.percent / 100 as pays
from products p
cross join lateral (
    select coalesce(max(l.percent_off), 0) as percent from live_promos l
    where (l.product_id is null and l.category is null) or l.product_id = p.id or l.category = p.category
) best
where p.active;

create table orders (
    id integer generated always as identity (start with 1001) primary key,
    request_id uuid not null unique,              -- stops a double tap ordering twice
    user_id integer references users on delete set null,
    customer_name text not null,
    phone text not null,
    address text not null,
    note text not null default '',
    status text not null default 'new' check (status in ('new', 'confirmed', 'delivered', 'cancelled')),
    total integer not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
create index orders_user_id on orders (user_id);

create table order_items (
    id serial primary key,
    order_id integer not null references orders on delete cascade,
    product_id integer references products on delete set null,
    name text not null,
    price integer not null,
    qty integer not null check (qty > 0),
    counted boolean not null default false        -- true: this line was taken out of stock
);
create index order_items_order_id on order_items (order_id);

create table messages (
    id serial primary key,
    name text not null,
    phone text not null,
    body text not null,
    status text not null default 'new' check (status in ('new', 'replied')),
    created_at timestamptz not null default now()
);

create table images (
    id uuid primary key default gen_random_uuid(),
    type text not null,
    data bytea not null,
    created_at timestamptz not null default now()
);

-- Recent sign-ins, orders and messages per visitor, to slow down guessing and spam
create table attempts (
    kind text not null,
    visitor text not null,
    at timestamptz not null default now()
);
create index attempts_lookup on attempts (kind, visitor, at);

-- What the team did: sign-ins, wrong passwords, resets, exports and deletions. Kept for 90 days.
create table activity (
    id serial primary key,
    at timestamptz not null default now(),
    who text not null,                            -- username, kept as text so the line outlives the account
    what text not null,
    device text not null
);
