# Restaurant ordering (core)
Needs Node 22+ and MongoDB.
1. npm install && npm run setup
2. docker compose up -d   (or set MONGODB_URI in apps/api/.env to an Atlas string)
3. npm run seed && npm run dev

"Connection refused" on port 4000 means the API is not running: read the lines marked [api] in the terminal.

3. Customer: http://localhost:5173  Staff: /staff (admin@, manager@, kitchen@, rider@demo.ng)
Paystack: set PAYSTACK_SECRET_KEY (test key first) and point the webhook to <api>/api/webhooks/paystack. Refund cancelled paid orders in the Paystack dashboard.
Not yet built: Flutterwave, refunds, refresh tokens, menu admin, inventory, delivery assignment, branches, promos, reports, notifications, Docker.

Super admin: super@demo.ng. In production set NODE_ENV=production on the API. Some browsers block cookies between vercel.app and onrender.com, so use one domain (for example example.ng and api.example.ng) or sessions won't survive a reload.

Stock updates use transactions, so MongoDB must be a replica set. Atlas already is; locally run `docker compose up -d` and use the URI in .env.example.

## Marketplace
Restaurants apply at /partner and stay hidden until a super admin approves them under Staff > Restaurants. After upgrading, run `npm run seed` once.
Payouts: create a subaccount for each restaurant in Paystack or Flutterwave, set your commission there, and save its code under Staff > Restaurants. Without a code, the money stays in the platform account.
# restaurant
