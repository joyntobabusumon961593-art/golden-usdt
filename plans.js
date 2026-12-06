/* Golden USDT reward plans UI - kept separate from index.html to avoid inline-script corruption. */
(function(){
  'use strict';
  function money(v){return Number(v||0).toFixed(2);}
  function escPlan(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  var plansCache=null, plansPromise=null;
  window.loadPlans=async function(){
    var cards=document.getElementById('planCards'), mine=document.getElementById('myPlans');
    if(!cards||!mine||typeof api!=='function')return;
    if(!plansCache)cards.innerHTML='<div class="card muted">Loading plans…</div>';
    try{
      var data=plansCache||await (plansPromise||(plansPromise=api('plans').then(function(d){plansCache=d;return d;}).finally(function(){plansPromise=null;})));
      var plans=Array.isArray(data.plans)?data.plans:[];
      var purchases=Array.isArray(data.purchases)?data.purchases:[];
      var reserve=document.getElementById('planReserve');
      if(reserve)reserve.textContent='$'+money(data.reserve_balance)+' USDT';
      cards.innerHTML=plans.map(function(p){
        var id=String(p.id||''), title=String(p.title||id).toUpperCase();
        return '<article class="plan-card"><div class="plan-name">'+escPlan(title)+'</div><div class="plan-price">$'+money(p.price)+' <small>USDT</small></div><div class="plan-facts"><div><small>DAILY REWARD</small><b>$'+money(p.daily_reward)+'</b></div><div><small>DURATION</small><b>'+Number(p.duration_days||15)+' DAYS</b></div></div><button class="btn gold wide" type="button" onclick="buyPlan(\''+escPlan(id)+'\',\''+escPlan(title)+'\','+Number(p.price||0)+')">BUY PLAN</button></article>';
      }).join('')||'<div class="card muted">No plans are currently available.</div>';
      mine.innerHTML=purchases.map(function(p){
        var total=Number(p.duration_days||15), paid=Number(p.paid_days||0);
        var ready=p.status==='active'&&p.next_payout_at&&Date.now()>=new Date(p.next_payout_at).getTime();
        var pct=Math.max(0,Math.min(100,paid/Math.max(1,total)*100));
        var next=p.next_payout_at?new Date(p.next_payout_at).toLocaleString():'Not scheduled';
        var control=p.status==='active'
          ? '<p class="muted">'+(ready?'Your daily reward is ready to claim.':'Next claim: '+escPlan(next))+'</p><button class="btn '+(ready?'gold':'')+' wide" type="button" '+(ready?'':'disabled')+' onclick="claimPlan('+Number(p.id)+')">'+(ready?'CLAIM $'+money(p.daily_reward):'NOT READY')+'</button>'
          : '<p class="muted">This plan is completed.</p>';
        return '<article class="card my-plan"><div class="row"><b>'+escPlan(String(p.plan_id||'').toUpperCase())+' PLAN</b><b>'+paid+'/'+total+' DAYS</b></div><p class="muted">Daily reward: $'+money(p.daily_reward)+' USDT</p><div class="plan-progress"><span style="width:'+pct+'%"></span></div>'+control+'</article>';
      }).join('')||'<div class="card muted">You have not purchased a plan yet.</div>';
    }catch(err){
      cards.innerHTML='<div class="card error">'+escPlan(err&&err.message||'Unable to load plans')+'</div>';
      mine.innerHTML='<div class="card muted">Could not load your plans.</div>';
    }
  };
  window.buyPlan=async function(id,title,price){
    if(!window.confirm('Buy '+title+' plan for $'+money(price)+' USDT?'))return;
    try{
      await api('plans/buy',{method:'POST',body:{plan_id:id}});
      var account=await api('me');
      if(account&&account.user){var balance=document.getElementById('balance');if(balance)balance.textContent=Number(account.user.balance||0).toFixed(3);}
      if(typeof window.toast==='function')window.toast(title+' plan purchased successfully');
      plansCache=null;
      plansCache=null;
      await window.loadPlans();
    }catch(err){if(typeof window.toast==='function')window.toast(err&&err.message||'Plan purchase failed');}
  };
  window.claimPlan=async function(id){
    try{
      await api('plans/claim',{method:'POST',body:{purchase_id:id}});
      var account=await api('me');
      if(account&&account.user){var balance=document.getElementById('balance');if(balance)balance.textContent=Number(account.user.balance||0).toFixed(3);}
      if(typeof window.toast==='function')window.toast('Daily reward claimed');
      await window.loadPlans();
    }catch(err){if(typeof window.toast==='function')window.toast(err&&err.message||'Claim failed');await window.loadPlans();}
  };
})();