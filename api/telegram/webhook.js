module.exports = async (req,res) => {
  if(req.method!=='POST') return res.status(405).json({error:'Method not allowed'});
  const crypto=require('crypto');
  const safe=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
  const secret=process.env.TELEGRAM_WEBHOOK_SECRET||'';
  if(!secret||!safe(req.headers['x-telegram-bot-api-secret-token']||'',secret)) return res.status(401).json({error:'Unauthorized'});
  const msg=req.body?.message, chat=msg?.chat, txt=String(msg?.text||'');
  if(chat?.type==='private'&&/^\/start(?:\s|$)/.test(txt)){
    const payload=(txt.match(/^\/start(?:\s+([^\s]+))?/)||[])[1]||'';
    const ref=payload.match(/^ref_(\d{1,20})$/);
    const app='https://golden-usdt.vercel.app/'+(ref?'?startapp='+encodeURIComponent('ref_'+ref[1]):'');
    const r=await fetch('https://api.telegram.org/bot'+process.env.TELEGRAM_BOT_TOKEN+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat.id,text:'Welcome to GOLDEN USDT! Tap below to continue.',reply_markup:{inline_keyboard:[[{text:'🚀 Open GOLDEN USDT',web_app:{url:app}}]]}})});
    if(!r.ok) return res.status(502).json({error:'Could not send bot reply'});
  }
  return res.status(200).json({ok:true});
};