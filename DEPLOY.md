# Deployment

## Frontend on Vercel

1. Push the repository and import it in Vercel.
2. Use the repository root; the included `vercel.json` builds `apps/web` and serves `apps/web/dist`.
3. Set `VITE_API_URL` in Vercel to the public API URL, without a trailing slash.
4. Deploy production, then set the API `WEB_ORIGIN` to the exact Vercel URL (for example `https://restaurant.vercel.app`). Multiple origins may be comma-separated.

The frontend also works as a standalone Vercel project: set Root Directory to `apps/web` and `VITE_API_URL` there.

## API

Vercel is not suitable for this API's long-lived Socket.IO server. Host `apps/api` on Render, Railway, Fly.io, or a VM/container service.

1. Create an MongoDB Atlas cluster and database user; use a replica-set/Atlas connection string.
2. Deploy this repo with the existing `Dockerfile`, or use Render's Docker runtime.
3. Set `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `SEED_PASSWORD`, and `WEB_ORIGIN`.
4. Set payment, Cloudinary, SMTP, SMS, and WhatsApp variables only for the integrations you use. See `apps/api/.env.example`.
5. Health check: `/api/health`.
6. Run `npm run seed -w api` once from a trusted machine for sample data, then replace demo accounts.

Use custom domains whenever possible (for example `app.example.com` and `api.example.com`). Set a long random `JWT_SECRET`, and keep database/payment secrets only in the hosting provider.

## Webhooks

- Paystack: `<API_URL>/api/webhooks/paystack`
- Flutterwave: `<API_URL>/api/webhooks/flutterwave`

## Tests

- `npm test -w api`
- `npm run build`
- `E2E_MONGODB_URI="mongodb://127.0.0.1:27017/e2e?replicaSet=rs0&directConnection=true" npm run test:e2e -w api` against an empty throwaway database

## API and events

All routes are under `/api`. Socket.IO is available at the API origin and needs a single persistent API instance unless an adapter is added.
