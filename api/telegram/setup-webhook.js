module.exports = async (req,res) => {
  if(req.method!=='GET') return res.status(405).json({error:'Method not allowed'});
  const crypto=require('crypto');
  const safe=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
  const secret=process.env.TELEGRAM_WEBHOOK_SECRET||'';
  if(!secret||!safe(req.query.key||'',secret)) return res.status(401).json({error:'Unauthorized'});
  const token=process.env.TELEGRAM_BOT_TOKEN;
  if(!token) return res.status(503).json({error:'Bot token missing'});
  const r=await fetch('https://api.telegram.org/bot'+token+'/setWebhook',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://golden-usdt.vercel.app/api/telegram/webhook',secret_token:secret,allowed_updates:['message']})});
  const data=await r.json().catch(()=>({}));
  return res.status(r.ok&&data.ok?200:502).json({ok:!!data.ok,result:data});
};