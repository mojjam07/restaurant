# Plan and progress
Structure: apps/api (Express, Mongoose, Socket.IO), apps/web (React, Vite, Tailwind).
Data: User, Food, Order (item snapshots, status history, payment, rider). Planned: Branch, Category, Customer, InventoryItem, Recipe, StockMovement, Promotion, Review, Notification, AuditLog.
Decisions: server prices every order; status changes are validated and atomic; payments verified with Paystack.
Money is whole naira.

- [x] 1 Foundation: login, refresh tokens, roles, customer accounts and order history, layouts (password reset moves to phase 7, with email)
- [ ] 2 Operations: done branches and isolation, staff creation, menu, sizes and extras, image links, cart, checkout; categories, Cloudinary upload, saved carts; category editing, branch hours and charges; missing restaurant name, logo and cover
- [ ] 3 Orders: done creation, transitions, board, tracking, table, filters, counts, detail view, CSV export; missing delivery time estimates, preferred time, toasts
- [ ] 4 Kitchen and delivery: done kitchen display, delay flags, rider profiles and stats, accept/reject, failed delivery, recipient name; missing maps and live location
- [x] 5 Payments and inventory: Paystack, Flutterwave (v3), bank transfer, refunds, transaction list, suppliers, purchases as stock-in, recipes, deductions (gateway calls untested)
- [x] 6 Reports: dashboard, trends, meals, categories, estimated profit, payment methods, delivery, customers, inventory, CSV and print-to-PDF
- [ ] 7 Finalisation: done in-app and email notifications, SMS and WhatsApp hooks, password reset; discount codes, staff audit log; missing payment-failed notice, promotional meal prices, reviews, staff deactivation, maps

Done: security pass, API end-to-end test, lint, API Dockerfile, DEPLOY.md.
Done: staff deactivation, homepage, branding.
Not used from the spec: shadcn/ui, TanStack Query, Zustand, React Hook Form, Multer; no frontend component tests.
Done: meal sale prices, reviews with moderation.
Done: multi-restaurant marketplace, payout codes, owners run all their branches.
Done: saved addresses, delivery estimates.
Done: scheduled orders.
Next: maps, delivery estimates, browser testing.
