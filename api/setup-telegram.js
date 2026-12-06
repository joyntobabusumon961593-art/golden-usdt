module.exports=async function handler(req,res){
  if(req.method!=='GET') return res.status(405).json({ok:false});
  if(req.query.key!=='GUSDT-WEBHOOK-SETUP-7f3c9a1e6d4b8c2f') return res.status(404).json({ok:false});
  const token=process.env.TELEGRAM_BOT_TOKEN;
  if(!token) return res.status(500).json({ok:false,error:'bot token missing'});
  try{
    const url='https://golden-usdt.vercel.app/api/telegram';
    const response=await fetch('https://api.telegram.org/bot'+token+'/setWebhook',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({url,allowed_updates:['message','edited_message']})
    });
    const data=await response.json();
    return res.status(response.ok&&data.ok?200:502).json({ok:!!data.ok,result:data.description||'Webhook configured'});
  }catch(error){return res.status(500).json({ok:false,error:'webhook setup failed'});}
};