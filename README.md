# Didi Good Essentials

The online shop for **Didi Good Essentials**, a household cleaning brand in Ghana, with a dashboard to run it.

Plain HTML, CSS and JavaScript with no build step. A small API (Vercel functions) talks to a Neon Postgres database.

## What it does

**For customers**
- Home page with promos ("Suds & Savings"), favourites and a message form ("Say Hello")
- Product page ("The Fresh Shelf") with search, categories and a basket
- An account, by phone number and password, is needed to check out. "Your Corner" lists past orders
- No online payment: the team calls to agree delivery and payment

- Installs as an app from "Get the app" (footer and phone menu). The app opens with its own loading animation, which browser tabs never show

**For the team**
- Press the footer logo five times to reach the sign-in page
- An overview with a sales graph, best sellers and order counts, from the last 7 days to the last 12 months
- Orders, products and stock, messages and promos. Admins also add, disable and reset staff and customers
- Admins can export orders, products, messages and customers as Excel files
- Every request is checked on the server. The hidden door is only there to keep the page out of sight
- Security: change password, sign out other devices and, for admins, recent sign-ins and sensitive changes

## Security

- `vercel.json` sends the security rules for every page. Scripts written inside a page run only if their hash is listed there; `npm test` says which hash to add after a change.
- `.vercelignore` and the redirect in `vercel.json` keep server files off the public site.
- Sign-in allows 10 tries per account from one address, and 100 per account from anywhere, in 15 minutes. Customers stay signed in for 30 days.
- The dashboard needs a sign-in on every visit. Its requests carry a key that only the open page holds; a refresh keeps it, leaving the page loses it. An open page is signed out after a day.
- The `activity` table records team sign-ins, wrong passwords, resets, exports and deletions for 90 days.

## Files

```
index.html, products.html, account.html   shop pages
admin.html, admin.js, admin.css           dashboard
didigood.css                              styles for every page
didigood.js, products.js, account.js      one script per shop page
shop.js                                   basket, sign-in, checkout, menu, footer
charts.js                                 graphs for the dashboard
ui.js                                     helpers shared by the shop and the dashboard
app.js                                    installing the app, offline notice
launch.js, suds.js                        the app's opening, and the suds it shares with the hero
app.webmanifest, sw.js                    app name and icons, offline copy of the pages
api/                                      one file per address, such as /api/orders
lib/                                      database, sessions, passwords, input checks
db/schema.sql, db/seed.sql                tables and starting products
scripts/                                  local server, tests, admin recovery
```

## Set up

1. Run `db/schema.sql`, then `db/seed.sql`, on an empty Postgres database.
2. In Vercel, add `DATABASE_URL` with the **pooled** connection string from Neon, then redeploy.
3. Create the first admin. This also recovers an admin who forgot their password:
   ```bash
   DATABASE_URL="..." node scripts/create-admin.js felix "Felix"
   ```

## Work on it locally

```bash
npm install
DATABASE_URL="..." npm run dev                                                # http://localhost:3000
DATABASE_URL=postgres://postgres@127.0.0.1:5432/didigood_test npm test        # erases that database
```

## The app

- `sw.js` keeps the pages and a few pictures for use offline. It never keeps anything from `/api/` or the dashboard.
- Pages and scripts come from the network first, so a deploy shows at once. When a page file is added or removed, update `SHELL` in `sw.js`.
- The opening plays only when the installed app starts, at `/?app`.

## Photo credits

Glass cleaner, laundry detergent, hand soap, gloves, sponges, dish brush, spray bottle and broom photos are from
[Unsplash](https://unsplash.com/license), with backgrounds removed. The detergent bottle was tinted. They are stand-ins until
there are photos of the real products.
