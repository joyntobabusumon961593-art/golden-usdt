const crypto = require('crypto');

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || '';
  const supplied = String(req.query?.key || '');
  if (!secret || !safeEqual(supplied, secret)) {
    return res.status(404).json({ ok: false });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return res.status(500).json({ ok: false, error: 'bot token missing' });

  try {
    const url = 'https://golden-usdt.vercel.app/api/telegram/webhook';
    const response = await fetch('https://api.telegram.org/bot' + token + '/setWebhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url,
        secret_token: secret,
        allowed_updates: ['message'],
        drop_pending_updates: false
      })
    });
    const data = await response.json().catch(() => ({}));
    return res.status(response.ok && data.ok ? 200 : 502).json({
      ok: !!data.ok,
      result: data.description || 'Webhook configuration failed'
    });
  } catch (error) {
    return res.status(500).json({ ok: false, error: 'webhook setup failed' });
  }
};
