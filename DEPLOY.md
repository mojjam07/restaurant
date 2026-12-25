# Deployment
1. **Atlas:** create a cluster and database user; copy the connection string.
2. **Render:** new Web Service from this repo using the Dockerfile. Health check path `/api/health`. Set every variable in `apps/api/.env.example` you use, plus `NODE_ENV=production` and `WEB_ORIGIN` (the exact web address, no trailing slash). Use one instance: Socket.IO needs a Redis adapter to run on more.
3. **Vercel:** root directory `apps/web`, set `VITE_API_URL` to the API address.
4. Use one domain (`example.ng` and `api.example.ng`) so sign-in cookies work.
5. Seed from your own machine with `MONGODB_URI` set to Atlas and a strong `SEED_PASSWORD`. It creates `@demo.ng` accounts and sample meals; replace them with real accounts before launch.
6. Webhooks: `<api>/api/webhooks/paystack` and `<api>/api/webhooks/flutterwave`.

## Tests
`npm test -w api` for unit tests. `E2E_MONGODB_URI="mongodb://127.0.0.1:27017/e2e?replicaSet=rs0&directConnection=true" npm run test:e2e -w api` against an empty database (drop it between runs).

## API and events
All routes are under `/api` and are defined in `apps/api/src/server.ts`, `auth.ts`, `payments.ts`, `inventory.ts` and `admin.ts`. Errors are `{ "error": string }`. Socket.IO: the client sends `track` (order number); the server sends `order:changed` (order number) and the client refetches.
