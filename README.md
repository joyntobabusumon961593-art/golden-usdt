# GOLDEN USDT

Telegram Mini App starter: frontend demo + Cloudflare Worker API + D1 schema.

## Current status
- `index.html`: responsive frontend demo.
- `src/worker.js`: API starter with Telegram Web App initData verification, signed sessions, user profile, plan listing, deposit/withdraw request submission, transaction history, and admin review endpoints.
- `schema.sql`: D1 database tables and a sample plan.
- No real wallet, blockchain watcher, ad network, automated payout, or live earning logic is configured.

## Deploy backend (Cloudflare)
1. Install Node.js and Wrangler, then run `npx wrangler login`.
2. Create D1: `npx wrangler d1 create golden-usdt-db`.
3. Copy the returned database ID into `wrangler.toml`.
4. Apply schema: `npx wrangler d1 execute golden-usdt-db --file=./schema.sql`.
5. Set secrets (never commit these values):
   - `npx wrangler secret put BOT_TOKEN` — Telegram bot token.
   - `npx wrangler secret put SESSION_SECRET` — long random secret (at least 32 random bytes).
   - `npx wrangler secret put ADMIN_TELEGRAM_IDS` — comma-separated numeric Telegram user IDs allowed to administer the app.
6. Deploy: `npx wrangler deploy`.

## API routes
- `GET /api/health`
- `POST /api/auth/telegram` body: `{"initData":"<Telegram.WebApp.initData>"}`
- `GET /api/plans`
- Authenticated: `GET /api/me`, `GET /api/transactions`
- Authenticated: `POST /api/deposit-requests` body: `{"amount":10,"txid":"..."}`
- Authenticated: `POST /api/withdraw-requests` body: `{"amount":2,"wallet":"0x..."}`
- Admin: `GET /api/admin/summary`, `GET /api/admin/transactions`
- Admin: `POST /api/admin/transactions/:id/approve|reject|paid`

## Important safety notes
- Deposit approval must happen only after independently verifying the BEP20 USDT transaction on-chain, including token contract, recipient, amount, confirmations, and replay/duplicate TXID checks. The current starter does not do this automatically.
- A withdrawal marked `paid` must only be marked after an operator has actually sent and verified the on-chain transfer. This starter does not send crypto.
- Do not use ordinary AdSense/AdMob placements as paid-to-watch rewards. Integrate only an ad provider that explicitly permits incentivized/rewarded traffic, and follow its terms.
- Never put bot tokens, private keys, seed phrases, or session secrets in source code or GitHub.
- Add Telegram Mini App domain and bot configuration after deploying the frontend and API. Restrict CORS to the real app origin before production.
- This code is a starter, not a production-ready financial service. Add rate limiting, audit logging, robust duplicate protection, atomic balance reservation, compliance review, and independent security testing before handling real funds.
