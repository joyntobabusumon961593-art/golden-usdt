const json=(res,status,body)=>res.status(status).setHeader('Content-Type','application/json').json(body);
module.exports=async function handler(req,res){
  if(req.method!=='POST') return json(res,405,{ok:false});
  const token=process.env.TELEGRAM_BOT_TOKEN;
  if(!token) return json(res,500,{ok:false});
  try{
    const update=req.body||{};
    const msg=update.message||update.edited_message;
    if(!msg || !msg.chat || !msg.from) return json(res,200,{ok:true});
    const text=String(msg.text||'').trim();
    if(!/^\/(start|help)(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(text)) return json(res,200,{ok:true});
    const chatId=msg.chat.id;
    const name=String(msg.from.first_name||'বন্ধু').slice(0,60);
    const appUrl='https://golden-usdt.vercel.app';
    const payload={
      chat_id:chatId,
      text:'স্বাগতম '+name+'! 👑\n\nGolden USDT Community-তে আপনাকে স্বাগতম। Mini App খুলে আপনার অ্যাকাউন্ট, Mining এবং Plans দেখতে নিচের বাটনে চাপ দিন।',
      reply_markup:{
        inline_keyboard:[
          [{text:'🚀 Open Golden USDT',web_app:{url:appUrl}}],
          [{text:'👥 Join Community',url:'https://t.me/Golden_Usdt_community'}]
        ]
      }
    };
    const sent=await fetch('https://api.telegram.org/bot'+token+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const result=await sent.json().catch(()=>({}));
    if(!sent.ok||!result.ok) console.error('Telegram sendMessage failed:',result.description||sent.status);
    return json(res,200,{ok:true});
  }catch(e){
    console.error('Telegram webhook error:',e.message);
    return json(res,200,{ok:true});
  }
};