# GOLDEN USDT

Telegram Mini App starter hosted on Vercel with Supabase as its database/API.

## Current architecture
- `index.html` and `plans.js`: Mini App frontend and plan UI.
- `api/[...path].js`: Telegram initData verification, signed sessions, user profile, plans, deposit/withdraw requests, referral registration, and admin API.
- `api/telegram/webhook`: Telegram bot webhook handled by the catch-all API route.
- `api/setup-telegram.js`: protected helper that registers the webhook using the Vercel environment secret.
- `admin/index.html`: admin panel.
- Supabase stores users, balances, plans, purchases, transactions, referrals, and app settings.

## Vercel environment variables

Configure these as encrypted/sensitive values in the Vercel project. Never commit their values:
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `TELEGRAM_BOT_TOKEN`
- `SESSION_SECRET` — long random secret (at least 32 random bytes).
- `TELEGRAM_ADMIN_ID` — numeric Telegram user ID of the administrator.
- `TELEGRAM_WEBHOOK_SECRET` — Telegram webhook secret token; use a random value of 1–256 characters using only letters, numbers, underscores, and hyphens.
- `ADMIN_USERNAME` and `ADMIN_PASSWORD` — admin panel credentials.

## Telegram webhook setup

1. Set all required environment variables in Vercel Production.
2. Redeploy after changing environment variables.
3. Open `/api/setup-telegram?key=<TELEGRAM_WEBHOOK_SECRET>` on the production domain. The endpoint checks the key against the server-side environment variable and registers `/api/telegram/webhook` with Telegram.
4. The webhook endpoint verifies Telegram's `X-Telegram-Bot-Api-Secret-Token` header.

Do not put the actual secret value in GitHub, screenshots, or public messages.

## API routes
- `POST /api/auth/telegram` — verify Telegram Mini App initData and create a session.
- `GET /api/me`, `GET /api/plans`, `GET /api/transactions`
- `POST /api/plans/buy`, `POST /api/plans/claim`
- `POST /api/deposit-requests`, `POST /api/withdraw-requests`
- Admin routes under `/api/admin/*`.

## Important safety notes
- The current project is a starter, not a production-ready financial service.
- Plan rewards are not guaranteed income. Do not accept real deposits or promise returns until the business model, reserve funding, legal requirements, and independent security review have been completed.
- Deposit approval must follow independent on-chain verification of the correct BEP20 USDT contract, recipient, amount, confirmations, and duplicate transaction IDs.
- A withdrawal may be marked paid only after the transfer has actually been sent and independently verified. This project does not itself send crypto.
- Add rate limiting, audit logging, atomic balance reservation, duplicate protection, compliance review, and independent security testing before handling real funds.
- Never put bot tokens, private keys, seed phrases, Supabase secret keys, or session secrets in source code or GitHub.
