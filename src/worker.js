const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Content-Type": "application/json; charset=utf-8"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
function fail(message, status = 400) { return json({ ok: false, error: message }, status); }
function hex(bytes) { return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join(""); }
async function hmac(keyBytes, message) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}
async function verifyTelegram(initData, botToken) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + "=" + v).join("\n");
  const secret = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  const expected = hex(await hmac(secret, check));
  if (expected.length !== hash.length) return null;
  let mismatch = 0;
  for (let i = 0; i < hash.length; i++) mismatch |= expected.charCodeAt(i) ^ hash.charCodeAt(i);
  if (mismatch) return null;
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !user.id) return null;
    return user;
  } catch { return null; }
}
async function makeToken(user, env) {
  const payload = btoa(JSON.stringify({ sub: String(user.id), name: user.first_name || "", exp: Math.floor(Date.now()/1000) + 86400 }))
    .replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  const sig = hex(await hmac(new TextEncoder().encode(env.SESSION_SECRET), payload));
  return payload + "." + sig;
}
async function readToken(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const [payload, signature] = token.split(".");
  if (!payload || !signature || !env.SESSION_SECRET) return null;
  const expected = hex(await hmac(new TextEncoder().encode(env.SESSION_SECRET), payload));
  if (signature !== expected) return null;
  try {
    const data = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (!data.sub || data.exp < Date.now()/1000) return null;
    return { id: data.sub, name: data.name || "" };
  } catch { return null; }
}
async function requireUser(request, env) {
  const user = await readToken(request, env);
  return user;
}
function isAdmin(user, env) {
  return (env.ADMIN_TELEGRAM_IDS || "").split(",").map(x => x.trim()).filter(Boolean).includes(String(user.id));
}
async function body(request) { try { return await request.json(); } catch { return {}; } }

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/api/health") return json({ ok: true, service: "golden-usdt-api", mode: "starter" });

    if (request.method === "POST" && path === "/api/auth/telegram") {
      if (!env.BOT_TOKEN || !env.SESSION_SECRET) return fail("Server auth secrets are not configured.", 503);
      const data = await body(request);
      const user = await verifyTelegram(String(data.initData || ""), env.BOT_TOKEN);
      if (!user) return fail("Telegram verification failed. Open this app from its Telegram bot.", 401);
      await env.DB.prepare("INSERT INTO users (telegram_id, first_name, username, created_at, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP) ON CONFLICT(telegram_id) DO UPDATE SET first_name=excluded.first_name, username=excluded.username, updated_at=CURRENT_TIMESTAMP")
        .bind(String(user.id), user.first_name || "", user.username || "").run();
      return json({ ok: true, token: await makeToken(user, env), user: { id: String(user.id), first_name: user.first_name || "", username: user.username || "" } });
    }

    if (request.method === "GET" && path === "/api/plans") {
      const result = await env.DB.prepare("SELECT id, name, price_usdt, description, active FROM plans WHERE active = 1 ORDER BY price_usdt").all();
      return json({ ok: true, plans: result.results || [] });
    }

    const user = await requireUser(request, env);
    if (!user) return fail("Authentication required.", 401);

    if (request.method === "GET" && path === "/api/me") {
      const row = await env.DB.prepare("SELECT telegram_id, first_name, username, created_at FROM users WHERE telegram_id = ?").bind(user.id).first();
      const totals = await env.DB.prepare("SELECT COALESCE(SUM(CASE WHEN type='deposit' AND status='approved' THEN amount ELSE 0 END),0) - COALESCE(SUM(CASE WHEN type='withdrawal' AND status='paid' THEN amount ELSE 0 END),0) AS balance FROM transactions WHERE telegram_id=?").bind(user.id).first();
      return json({ ok: true, user: row, balance_usdt: Number(totals?.balance || 0) });
    }

    if (request.method === "POST" && path === "/api/deposit-requests") {
      const data = await body(request);
      const amount = Number(data.amount);
      const txid = String(data.txid || "").trim();
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return fail("Enter a valid amount.");
      if (txid.length < 20 || txid.length > 150) return fail("Enter a valid transaction hash.");
      const result = await env.DB.prepare("INSERT INTO transactions (telegram_id,type,amount,txid,status,created_at) VALUES (?,'deposit',?,?, 'pending',CURRENT_TIMESTAMP)")
        .bind(user.id, amount.toFixed(6), txid).run();
      return json({ ok: true, request_id: result.meta.last_row_id, message: "Deposit request submitted for manual verification. Balance is not credited yet." }, 201);
    }

    if (request.method === "POST" && path === "/api/withdraw-requests") {
      const data = await body(request);
      const amount = Number(data.amount);
      const wallet = String(data.wallet || "").trim();
      if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) return fail("Enter a valid amount.");
      if (!/^0x[a-fA-F0-9]{40}$/.test(wallet)) return fail("Enter a valid BEP20 wallet address.");
      const balance = await env.DB.prepare("SELECT COALESCE(SUM(CASE WHEN type='deposit' AND status='approved' THEN amount ELSE 0 END),0) - COALESCE(SUM(CASE WHEN type='withdrawal' AND status IN ('pending','paid') THEN amount ELSE 0 END),0) AS available FROM transactions WHERE telegram_id=?").bind(user.id).first();
      if (amount > Number(balance?.available || 0)) return fail("Insufficient available balance.", 409);
      const result = await env.DB.prepare("INSERT INTO transactions (telegram_id,type,amount,wallet,status,created_at) VALUES (?,'withdrawal',?,?, 'pending',CURRENT_TIMESTAMP)")
        .bind(user.id, amount.toFixed(6), wallet).run();
      return json({ ok: true, request_id: result.meta.last_row_id, message: "Withdrawal request queued. No automatic payout is enabled." }, 201);
    }

    if (request.method === "GET" && path === "/api/transactions") {
      const result = await env.DB.prepare("SELECT id,type,amount,txid,wallet,status,created_at FROM transactions WHERE telegram_id=? ORDER BY id DESC LIMIT 100").bind(user.id).all();
      return json({ ok: true, transactions: result.results || [] });
    }

    if (path.startsWith("/api/admin/")) {
      if (!isAdmin(user, env)) return fail("Admin access denied.", 403);
      if (request.method === "GET" && path === "/api/admin/summary") {
        const users = await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first();
        const pending = await env.DB.prepare("SELECT COUNT(*) AS total FROM transactions WHERE status='pending'").first();
        return json({ ok: true, users: users.total, pending_requests: pending.total });
      }
      if (request.method === "GET" && path === "/api/admin/transactions") {
        const result = await env.DB.prepare("SELECT id,telegram_id,type,amount,txid,wallet,status,created_at FROM transactions WHERE status='pending' ORDER BY id ASC LIMIT 200").all();
        return json({ ok: true, transactions: result.results || [] });
      }
      const match = path.match(/^\/api\/admin\/transactions\/(\d+)\/(approve|reject|paid)$/);
      if (request.method === "POST" && match) {
        const id = Number(match[1]), action = match[2];
        const tx = await env.DB.prepare("SELECT id,type,status FROM transactions WHERE id=?").bind(id).first();
        if (!tx || tx.status !== "pending") return fail("Request not found or already processed.", 404);
        if (action === "approve" && tx.type !== "deposit") return fail("Only deposits can be approved. Use paid after sending a withdrawal.", 400);
        if (action === "paid" && tx.type !== "withdrawal") return fail("Only withdrawals can be marked paid.", 400);
        const status = action === "reject" ? "rejected" : action === "paid" ? "paid" : "approved";
        await env.DB.prepare("UPDATE transactions SET status=?, reviewed_by=?, reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(status, user.id, id).run();
        return json({ ok: true, status, note: status === "approved" ? "Deposit balance credited after manual verification." : status === "paid" ? "Marked paid. Ensure the on-chain transfer was actually sent." : "Request rejected." });
      }
    }
    return fail("Not found.", 404);
  }
};
