const crypto = require('crypto');

const json = (res, status, body) => res.status(status).setHeader('Content-Type','application/json').json(body);
const b64 = (v) => Buffer.from(v).toString('base64url');
const safeEqual = (a,b) => {
  const x=Buffer.from(String(a)); const y=Buffer.from(String(b));
  return x.length===y.length && crypto.timingSafeEqual(x,y);
};
function config() {
  const {SUPABASE_URL, SUPABASE_SECRET_KEY, TELEGRAM_BOT_TOKEN, SESSION_SECRET, TELEGRAM_ADMIN_ID}=process.env;
  if(!SUPABASE_URL || !SUPABASE_SECRET_KEY || !TELEGRAM_BOT_TOKEN || !SESSION_SECRET || !TELEGRAM_ADMIN_ID) throw new Error('Server configuration incomplete');
  return {url:SUPABASE_URL.replace(/\/$/,''), key:SUPABASE_SECRET_KEY, bot:TELEGRAM_BOT_TOKEN, secret:SESSION_SECRET, admin:String(TELEGRAM_ADMIN_ID)};
}
async function db(path, options={}) {
  const c=config();
  const r=await fetch(c.url+'/rest/v1/'+path,{...options,headers:{
    apikey:c.key, Authorization:'Bearer '+c.key, 'Content-Type':'application/json',
    ...(options.headers||{})
  }});
  const text=await r.text(); let data=null; try{data=text?JSON.parse(text):null}catch{}
  if(!r.ok) throw new Error(data?.message||data?.hint||'Database request failed');
  return {data,headers:r.headers};
}
function validateInitData(initData, botToken) {
  if(typeof initData!=='string' || initData.length>8192) throw new Error('Telegram login data missing');
  const p=new URLSearchParams(initData); const hash=p.get('hash'); if(!hash) throw new Error('Invalid Telegram login data');
  p.delete('hash');
  const pairs=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v);
  const secretKey=crypto.createHmac('sha256','WebAppData').update(botToken).digest();
  const expected=crypto.createHmac('sha256',secretKey).update(pairs.join('\n')).digest('hex');
  if(!safeEqual(hash,expected)) throw new Error('Telegram signature verification failed');
  const authDate=Number(p.get('auth_date'));
  if(!Number.isFinite(authDate) || Math.abs(Date.now()/1000-authDate)>86400) throw new Error('Telegram login expired');
  const user=JSON.parse(p.get('user')||'null');
  if(!user || !/^\d+$/.test(String(user.id))) throw new Error('Telegram user missing');
  return user;
}
function signSession(payload, secret) {
  const body=b64(JSON.stringify({...payload,exp:Math.floor(Date.now()/1000)+43200}));
  const sig=crypto.createHmac('sha256',secret).update(body).digest('base64url');
  return body+'.'+sig;
}
function readSession(req, c) {
  const h=req.headers.authorization||''; const token=h.startsWith('Bearer ')?h.slice(7):'';
  const [body,sig]=token.split('.'); if(!body||!sig) throw new Error('Please log in again');
  const expected=crypto.createHmac('sha256',c.secret).update(body).digest('base64url');
  if(!safeEqual(sig,expected)) throw new Error('Invalid session');
  const p=JSON.parse(Buffer.from(body,'base64url').toString());
  if(p.exp<Math.floor(Date.now()/1000)) throw new Error('Session expired');
  return p;
}
const num=(v)=>Number.isFinite(Number(v))?Number(v):0;
async function rpc(name,args) {
  return db('rpc/'+name,{method:'POST',body:JSON.stringify(args),headers:{Prefer:'return=representation'}});
}
async function handler(req,res) {
  if(req.method==='OPTIONS') return res.status(204).end();
  try {
    const c=config();
    const url=new URL(req.url,'https://local.invalid');
    const path=url.pathname.replace(/^\/api\/?/,'').split('/').filter(Boolean);
    if(path[0]==='telegram' && path[1]==='setup-webhook' && req.method==='GET') {
      const supplied=url.searchParams.get('key')||'';
      if(!process.env.TELEGRAM_WEBHOOK_SECRET || !safeEqual(supplied,process.env.TELEGRAM_WEBHOOK_SECRET)) return json(res,401,{error:'Unauthorized'});
      const webhookUrl='https://golden-usdt.vercel.app/api/telegram/webhook';
      const result=await fetch('https://api.telegram.org/bot'+c.bot+'/setWebhook',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:webhookUrl,secret_token:process.env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['message'],drop_pending_updates:false})});
      const data=await result.json().catch(()=>({}));
      return json(res,result.ok&&data.ok?200:502,{ok:!!data.ok,result:data});
    }
    if(path[0]==='telegram' && path[1]==='webhook' && req.method==='POST') {
      const secretHeader=req.headers['x-telegram-bot-api-secret-token']||'';
      if(!process.env.TELEGRAM_WEBHOOK_SECRET || !safeEqual(secretHeader,process.env.TELEGRAM_WEBHOOK_SECRET)) return json(res,401,{error:'Unauthorized webhook'});
      const update=req.body||{};
      const message=update.message;
      const chat=message?.chat;
      const textMessage=String(message?.text||'');
      if(chat?.type==='private' && /^\/start(?:\s|$)/.test(textMessage)) {
        const payload=(textMessage.match(/^\/start(?:\s+([^\s]+))?/)||[])[1]||'';
        const match=payload.match(/^ref_(\d{1,20})$/);
        const appUrl='https://golden-usdt.vercel.app/'+(match?'?startapp='+encodeURIComponent('ref_'+match[1]):'');
        const replyMarkup={inline_keyboard:[[{text:'🚀 Open GOLDEN USDT',web_app:{url:appUrl}}]]};
        const welcome='Welcome to GOLDEN USDT! Tap below to continue.';
        await fetch('https://api.telegram.org/bot'+c.bot+'/sendMessage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat.id,text:welcome,reply_markup:replyMarkup})});
      }
      return json(res,200,{ok:true});
    }
    if(path[0]==='auth' && path[1]==='telegram' && req.method==='POST') {
      const user=validateInitData(req.body?.initData,c.bot);
      const launchParams=new URLSearchParams(req.body?.initData||'');
      const startParam=launchParams.get('start_param')||'';
      const memberUrl='https://api.telegram.org/bot'+c.bot+'/getChatMember?chat_id='+encodeURIComponent('@Golden_Usdt_community')+'&user_id='+encodeURIComponent(user.id);
      let memberResponse,memberData={};
      for(let attempt=0;attempt<2;attempt++){
        try{
          memberResponse=await fetch(memberUrl,{signal:AbortSignal.timeout(8000),cache:'no-store'});
          memberData=await memberResponse.json().catch(()=>({}));
          if(memberResponse.ok&&memberData.ok) break;
        }catch(err){memberData={description:err.message||'Telegram request failed'};}
        if(attempt===0) await new Promise(resolve=>setTimeout(resolve,500));
      }
      const membershipVerified=!!(memberResponse?.ok && memberData.ok);
      if(!membershipVerified){
        console.error('Telegram getChatMember failed:',memberResponse?.status,memberData.description||'Unknown Telegram API error');
        return json(res,403,{membership_required:true,channel_url:'https://t.me/Golden_Usdt_community',error:'Membership could not be verified. Please join the official channel, then tap Verify Membership again.'});
      }
      const member=memberData.result||{};
      const joined=['creator','administrator','member'].includes(member.status) || (member.status==='restricted' && member.is_member===true);
      if(!joined) return json(res,403,{membership_required:true,channel_url:'https://t.me/Golden_Usdt_community',error:'Please join our Telegram community channel first, then tap Verify Membership.'});
      await db('golden_users?on_conflict=telegram_user_id',{method:'POST',body:JSON.stringify({
        telegram_user_id:user.id,username:user.username||null,first_name:user.first_name||''
      }),headers:{Prefer:'resolution=merge-duplicates,return=minimal'}});
      let referral=null;
      const referralMatch=startParam.match(/^ref_(\d{1,20})$/);
      if(referralMatch){
        try{const registered=await rpc('golden_register_referral',{p_user_id:user.id,p_referrer_id:referralMatch[1]});referral=registered.data;}
        catch(e){console.error('Referral registration failed:',e.message);}
      }
      const token=signSession({id:String(user.id),username:user.username||null,first_name:user.first_name||'',admin:String(user.id)===c.admin},c.secret);
      return json(res,200,{token,user:{id:user.id,username:user.username||null,first_name:user.first_name||''},is_admin:String(user.id)===c.admin,referral});
    }
    if(path[0]==='admin' && path[1]==='login' && req.method==='POST') {
      const username=String(req.body?.username||'');
      const password=String(req.body?.password||'');
      const expectedUser=process.env.ADMIN_USERNAME||'';
      const expectedPass=process.env.ADMIN_PASSWORD||'';
      if(!expectedUser || !expectedPass) return json(res,503,{error:'Admin login is not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD in Vercel.'});
      if(!safeEqual(username,expectedUser) || !safeEqual(password,expectedPass)) return json(res,401,{error:'Incorrect username or password'});
      const token=signSession({id:c.admin,admin:true,role:'admin'},c.secret,req.body?.remember===true?2592000:43200);
      return json(res,200,{token,ok:true});
    }
    if(path[0]==='app-config' && req.method==='GET') {
      const keys='maintenance_enabled,mining_enabled,withdrawals_enabled,plans_enabled,announcement,app_title';
      const r=await db('golden_app_settings?setting_key=in.('+keys+')&select=setting_key,setting_value');
      const map=Object.fromEntries((r.data||[]).map(x=>[x.setting_key,x.setting_value]));
      return json(res,200,{maintenance_enabled:map.maintenance_enabled===true,mining_enabled:map.mining_enabled!==false,withdrawals_enabled:map.withdrawals_enabled!==false,plans_enabled:map.plans_enabled!==false,announcement:String(map.announcement||''),app_title:String(map.app_title||'GOLDEN USDT')});
    }
    const session=readSession(req,c);
    const isAdmin=session.admin===true && (session.role==='admin' || session.id===c.admin);
    if(!isAdmin && path[0]!=='app-config') {
      const m=await db('golden_app_settings?setting_key=eq.maintenance_enabled&select=setting_value');
      if(m.data?.[0]?.setting_value===true) return json(res,503,{error:'The app is temporarily under maintenance. Please try again later.'});
    }
    if(path[0]==='mining' && (req.method==='GET'||(path[1]==='claim'&&req.method==='POST'))) {
      const f=await db('golden_app_settings?setting_key=eq.mining_enabled&select=setting_value');
      if(f.data?.[0]?.setting_value===false) return json(res,403,{error:'Mining is temporarily disabled.'});
    }
    if(path[0]==='plans' && (req.method==='GET'||req.method==='POST')) {
      const f=await db('golden_app_settings?setting_key=eq.plans_enabled&select=setting_value');
      if(f.data?.[0]?.setting_value===false) return json(res,403,{error:'Plans are temporarily disabled.'});
    }
    if(path[0]==='withdraw' && req.method==='POST') {
      const f=await db('golden_app_settings?setting_key=eq.withdrawals_enabled&select=setting_value');
      if(f.data?.[0]?.setting_value===false) return json(res,403,{error:'Withdrawals are temporarily disabled.'});
    }
    if(path[0]==='mining' && req.method==='GET') {
      const state=await rpc('golden_mining_start',{p_user_id:session.id});
      const row=Array.isArray(state.data)?state.data[0]:state.data;
      return json(res,200,{mining:row||null});
    }
    if(path[0]==='mining' && path[1]==='claim' && req.method==='POST') {
      const claimed=await rpc('golden_mining_claim',{p_user_id:session.id});
      const row=Array.isArray(claimed.data)?claimed.data[0]:claimed.data;
      return json(res,200,{ok:true,claim:row});
    }
    if(path[0]==='plans' && req.method==='GET') {
      const [plans,purchases,reserve]=await Promise.all([
        db('golden_plans?active=eq.true&select=id,title,price,daily_reward,duration_days&order=price.asc'),
        db('golden_plan_purchases?telegram_user_id=eq.'+session.id+'&select=id,plan_id,purchase_price,daily_reward,duration_days,paid_days,purchased_at,next_payout_at,status&order=purchased_at.desc'),
        db('golden_reward_reserve? id=eq.true&select=balance'.replace(' ',''))
      ]);
      return json(res,200,{plans:plans.data||[],purchases:purchases.data||[],reserve_balance:num(reserve.data?.[0]?.balance)});
    }
    if(path[0]==='plans' && path[1]==='buy' && req.method==='POST') {
      const planId=String(req.body?.plan_id||'');
      if(!['silver','gold','epic'].includes(planId)) return json(res,400,{error:'Invalid plan'});
      const bought=await rpc('golden_plan_buy',{p_user_id:session.id,p_plan_id:planId});
      return json(res,200,{ok:true,purchase:bought.data});
    }
    if(path[0]==='plans' && path[1]==='claim' && req.method==='POST') {
      const id=Number(req.body?.purchase_id);
      if(!Number.isSafeInteger(id)||id<=0) return json(res,400,{error:'Invalid plan purchase'});
      const claimed=await rpc('golden_plan_claim',{p_user_id:session.id,p_purchase_id:id});
      return json(res,200,{ok:true,claim:claimed.data});
    }
    if(path[0]==='me' && req.method==='GET') {
      const u=await db('golden_users?telegram_user_id=eq.'+encodeURIComponent(session.id)+'&select=*');
      return json(res,200,{user:u.data?.[0]||null});
    }
    if(path[0]==='transactions' && req.method==='GET') {
      const [d,w]=await Promise.all([
        db('golden_deposit_requests?telegram_user_id=eq.'+session.id+'&select=id,amount,txid,status,created_at&order=created_at.desc&limit=50'),
        db('golden_withdrawals?telegram_user_id=eq.'+session.id+'&select=id,amount,wallet_address,status,txid,created_at&order=created_at.desc&limit=50')
      ]);
      const transactions=[...(d.data||[]).map(x=>({...x,type:'deposit'})),...(w.data||[]).map(x=>({...x,type:'withdrawal'}))].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
      return json(res,200,{transactions});
    }
    if(path[0]==='withdraw' && req.method==='POST') {
      const amount=num(req.body?.amount), wallet=String(req.body?.wallet_address||'').trim();
      if(!(amount>=3 && amount<=1000000) || !/^0x[a-fA-F0-9]{40}$/.test(wallet)) return json(res,400,{error:'Enter a valid amount (minimum 3 USDT) and BEP20 wallet'});
      const result=await rpc('golden_request_withdrawal',{p_user_id:session.id,p_amount:amount,p_wallet:wallet});
      return json(res,200,{ok:true,result:result.data});
    }
    if(path[0]==='deposit-info' && req.method==='GET') {
      const settings=await db('golden_app_settings?setting_key=in.(deposits_enabled,deposit_wallet)&select=setting_key,setting_value');
      const map=Object.fromEntries((settings.data||[]).map(x=>[x.setting_key,x.setting_value]));
      return json(res,200,{enabled:map.deposits_enabled===true,wallet:map.deposit_wallet||null,network:'BEP20'});
    }
    if(path[0]==='deposit' && req.method==='POST') {
      const settings=await db('golden_app_settings?setting_key=in.(deposits_enabled,deposit_wallet)&select=setting_key,setting_value');
      const map=Object.fromEntries((settings.data||[]).map(x=>[x.setting_key,x.setting_value]));
      if(map.deposits_enabled!==true || !map.deposit_wallet) return json(res,403,{error:'Deposits are not configured yet. Please contact admin.'});
      const amount=num(req.body?.amount), txid=String(req.body?.txid||'').trim();
      if(!(amount>=1 && amount<=1000000) || !txid || txid.length>160) return json(res,400,{error:'Minimum deposit is 1 USDT. Enter an amount and transaction ID'});
      const result=await db('golden_deposit_requests',{method:'POST',body:JSON.stringify({telegram_user_id:session.id,amount,network:'BEP20',wallet_address:map.deposit_wallet,txid}),headers:{Prefer:'return=representation'}});
      return json(res,201,{ok:true,request:result.data?.[0]});
    }
    if(path[0]==='admin') {
      if(!isAdmin) return json(res,403,{error:'Admin access required'});
      if(path[1]==='developer' && req.method==='GET') {
        const keys='maintenance_enabled,mining_enabled,withdrawals_enabled,plans_enabled,announcement,app_title';
        const r=await db('golden_app_settings?setting_key=in.('+keys+')&select=setting_key,setting_value');
        const map=Object.fromEntries((r.data||[]).map(x=>[x.setting_key,x.setting_value]));
        return json(res,200,{settings:{maintenance_enabled:map.maintenance_enabled===true,mining_enabled:map.mining_enabled!==false,withdrawals_enabled:map.withdrawals_enabled!==false,plans_enabled:map.plans_enabled!==false,announcement:String(map.announcement||''),app_title:String(map.app_title||'GOLDEN USDT')}});
      }
      if(path[1]==='developer' && req.method==='POST') {
        const b=req.body||{};
        const boolKeys=['maintenance_enabled','mining_enabled','withdrawals_enabled','plans_enabled'];
        const rows=[];
        for(const key of boolKeys) if(typeof b[key]==='boolean') rows.push({setting_key:key,setting_value:b[key]});
        if(typeof b.announcement==='string') rows.push({setting_key:'announcement',setting_value:b.announcement.slice(0,500)});
        if(typeof b.app_title==='string' && b.app_title.trim()) rows.push({setting_key:'app_title',setting_value:b.app_title.trim().slice(0,40)});
        if(!rows.length) return json(res,400,{error:'No valid settings provided'});
        await db('golden_app_settings?on_conflict=setting_key',{method:'POST',body:JSON.stringify(rows),headers:{Prefer:'resolution=merge-duplicates,return=minimal'}});
        return json(res,200,{ok:true});
      }
      if(path[1]==='settings' && req.method==='GET') {
        const settings=await db('golden_app_settings?setting_key=in.(deposits_enabled,deposit_wallet)&select=setting_key,setting_value');
        const map=Object.fromEntries((settings.data||[]).map(x=>[x.setting_key,x.setting_value]));
        return json(res,200,{deposits_enabled:map.deposits_enabled===true,deposit_wallet:map.deposit_wallet||''});
      }
      if(path[1]==='settings' && req.method==='POST') {
        const wallet=String(req.body?.deposit_wallet||'').trim();
        const enabled=req.body?.deposits_enabled===true;
        if(wallet && !/^0x[a-fA-F0-9]{40}$/.test(wallet)) return json(res,400,{error:'Enter a valid BEP20 wallet address'});
        if(enabled && !wallet) return json(res,400,{error:'Set the deposit wallet before enabling deposits'});
        await db('golden_app_settings?on_conflict=setting_key',{method:'POST',body:JSON.stringify([
          {setting_key:'deposit_wallet',setting_value:wallet},
          {setting_key:'deposits_enabled',setting_value:enabled}
        ]),headers:{Prefer:'resolution=merge-duplicates,return=minimal'}});
        return json(res,200,{ok:true,deposit_wallet:wallet,deposits_enabled:enabled});
      }
      if(path[1]==='plans' && req.method==='GET') {
        const [rsv,logs]=await Promise.all([
          db('golden_reward_reserve?id=eq.true&select=balance'),
          db('golden_reward_reserve_log?select=id,amount,action,note,admin_id,created_at&order=created_at.desc&limit=30')
        ]);
        return json(res,200,{reserve_balance:num(rsv.data?.[0]?.balance),logs:logs.data||[]});
      }
      if(path[1]==='plans' && path[2]==='fund' && req.method==='POST') {
        const amount=num(req.body?.amount),note=String(req.body?.note||'').slice(0,200);
        if(!(amount>0&&amount<=10000000)) return json(res,400,{error:'Enter a valid reserve amount'});
        const result=await rpc('golden_admin_fund_reserve',{p_amount:amount,p_admin_id:session.id,p_note:note||'Admin reserve funding'});
        return json(res,200,{ok:true,reserve_balance:num(result.data)});
      }
      if(path[1]==='summary' && req.method==='GET') {
        const [u,d,w]=await Promise.all([
          db('golden_users?select=telegram_user_id',{headers:{Prefer:'count=exact'}}),
          db('golden_deposit_requests?status=eq.pending&select=id',{headers:{Prefer:'count=exact'}}),
          db('golden_withdrawals?status=eq.pending&select=id',{headers:{Prefer:'count=exact'}})
        ]);
        const count=h=>Number((h.get('content-range')||'*/0').split('/')[1]||0);
        return json(res,200,{users:count(u.headers),pending_requests:count(d.headers)+count(w.headers)});
      }
      if(path[1]==='users' && req.method==='GET') {
        const q=String(url.searchParams.get('q')||'').trim();
        const filter=q ? '&or=(username.ilike.*'+encodeURIComponent(q)+'*,first_name.ilike.*'+encodeURIComponent(q)+'*,telegram_user_id.eq.'+encodeURIComponent(q)+')' : '';
        const users=await db('golden_users?select=telegram_user_id,username,first_name,balance,referrals,created_at&order=created_at.desc&limit=200'+filter);
        return json(res,200,{users:users.data||[]});
      }
      if(path[1]==='users' && path[2] && path[3]==='balance' && req.method==='POST') {
        if(!/^\\d+$/.test(path[2])) return json(res,400,{error:'Invalid Telegram user ID'});
        const amount=num(req.body?.amount), mode=String(req.body?.mode||'');
        if(!(amount>0 && amount<=1000000) || !['add','deduct'].includes(mode)) return json(res,400,{error:'Enter a valid amount and action'});
        const result=await rpc('golden_admin_adjust_balance',{p_user_id:path[2],p_amount:amount,p_mode:mode});
        return json(res,200,{ok:true,balance:result.data});
      }
      if(path[1]==='transactions' && req.method==='GET') {
        const status=String(url.searchParams.get('status')||'pending');
        const allowed=['pending','approved','rejected','paid','all'];
        if(!allowed.includes(status)) return json(res,400,{error:'Invalid status filter'});
        const filter=status==='all'?'':'status=eq.'+status+'&';
        const [d,w]=await Promise.all([
          db('golden_deposit_requests?'+filter+'select=id,telegram_user_id,amount,txid,wallet_address,status,created_at&order=created_at.desc&limit=300'),
          db('golden_withdrawals?'+filter+'select=id,telegram_user_id,amount,wallet_address,txid,status,created_at&order=created_at.desc&limit=300')
        ]);
        const combined=[...(d.data||[]).map(x=>({...x,type:'deposit',telegram_id:String(x.telegram_user_id),txid:x.txid,wallet:x.wallet_address})),...(w.data||[]).map(x=>({...x,type:'withdrawal',telegram_id:String(x.telegram_user_id),wallet:x.wallet_address}))];
        const ids=[...new Set(combined.map(x=>x.telegram_id).filter(id=>/^\\d+$/.test(id)))];
        let userMap={};
        if(ids.length){
          const users=await db('golden_users?telegram_user_id=in.('+ids.join(',')+')&select=telegram_user_id,first_name,username');
          userMap=Object.fromEntries((users.data||[]).map(u=>[String(u.telegram_user_id),{first_name:u.first_name||'User',username:u.username||''}]));
        }
        const transactions=combined.map(x=>({...x,...(userMap[x.telegram_id]||{first_name:'User',username:''})})).sort((x,y)=>{
          const diff=Date.parse(y.created_at||0)-Date.parse(x.created_at||0);
          return Number.isFinite(diff)&&diff!==0?diff:Number(y.id||0)-Number(x.id||0);
        });
        return json(res,200,{transactions});
      }
      if(path[1]==='transactions' && path[2] && req.method==='POST') {
        const id=path[2], action=path[3];
        if(!/^\d+$/.test(id)) return json(res,400,{error:'Invalid request ID'});
        let result;
        if(action==='approve-withdrawal') { result=await rpc('golden_approve_withdrawal',{p_request_id:id}); }
        else if(action==='approve' || action==='approve-deposit') {
          const check=await db('golden_deposit_requests?id=eq.'+id+'&select=id');
          if(check.data?.length) result=await rpc('golden_approve_deposit',{p_request_id:id,p_admin_id:session.id});
          else return json(res,400,{error:'Withdrawal approval is not supported as a separate step; mark it paid after sending funds.'});
        }
        else if(action==='reject') {
          const check=await db('golden_deposit_requests?id=eq.'+id+'&select=id');
          if(check.data?.length) result=await rpc('golden_reject_deposit',{p_request_id:id,p_admin_id:session.id});
          else result=await rpc('golden_reject_withdrawal',{p_request_id:id});
        } else if(action==='paid') {
          const txid=String(req.body?.txid||'').trim();
          result=await rpc('golden_mark_paid',{p_request_id:id,p_txid:txid||null});
        } else return json(res,404,{error:'Unknown admin action'});
        return json(res,200,{ok:true,note:'Request updated',result:result.data});
      }
    }
    return json(res,404,{error:'API route not found'});
  } catch(e) {
    const message=e.message||'Unexpected server error';
    const status=/login|session|signature|Telegram/i.test(message)?401:500;
    return json(res,status,{error:message});
  }
}
module.exports=handler;
