import {db,json,body,userFromRequest} from '../lib/aj.js';

const DAY_MS=86400000;
export default async function handler(req,res){
  try{
    const supabase=db(),user=await userFromRequest(req,supabase);
    if(!user)return json(res,401,{error:'Sign in to check outage recovery.'});
    if(req.method==='GET'){
      const {data:subs,error:subError}=await supabase.from('aj_subscriptions')
        .select('id,plan_code,status,starts_at,ends_at,created_at,payment_id')
        .eq('user_id',user.id).in('status',['active','expired'])
        .not('payment_id','is',null).not('ends_at','is',null)
        .order('created_at',{ascending:false});
      if(subError)throw subError;
      const validSubs=subs||[];
      if(!validSubs.length)return json(res,200,{outages:[]});
      const paymentIds=[...new Set(validSubs.map(s=>s.payment_id).filter(Boolean))];
      const {data:payments,error:paymentError}=await supabase.from('aj_payments')
        .select('id,created_at').in('id',paymentIds).eq('status','verified');
      if(paymentError)throw paymentError;
      const paidById=new Map((payments||[]).map(p=>[p.id,p]));
      const windowStart=Date.parse('2026-12-26T00:00:00.000Z'),windowEnd=Date.parse('2026-12-30T00:00:00.000Z');
      const paidSubs=validSubs.filter(s=>{const payment=paidById.get(s.payment_id),purchasedAt=new Date(payment?.created_at||0).getTime();return payment&&purchasedAt>=windowStart&&purchasedAt<windowEnd;});
      if(!paidSubs.length)return json(res,200,{outages:[]});
      const {data:events,error:eventError}=await supabase.from('aj_service_outages')
        .select('id,title,details,starts_at,ends_at').eq('status','resolved')
        .eq('recovery_enabled',true).not('ends_at','is',null)
        .order('starts_at',{ascending:false}).limit(30);
      if(eventError)throw eventError;
      if(!events?.length)return json(res,200,{outages:[]});
      const {data:claims,error:claimError}=await supabase.from('aj_outage_recovery_claims')
        .select('outage_id').eq('user_id',user.id);
      if(claimError)throw claimError;
      const claimed=new Set((claims||[]).map(c=>c.outage_id));
      const eligible=[];
      for(const event of events){
        if(claimed.has(event.id))continue;
        const outageStart=Math.max(new Date(event.starts_at).getTime(),windowStart),outageEnd=Math.min(new Date(event.ends_at).getTime(),windowEnd);
        const sub=paidSubs.find(s=>{
          const subStart=new Date(s.starts_at).getTime(),subEnd=new Date(s.ends_at).getTime();
          const overlapStart=Math.max(subStart,outageStart);
          const overlapEnd=Math.min(subEnd,outageEnd);
          return Number.isFinite(subStart)&&Number.isFinite(subEnd)&&overlapEnd>overlapStart;
        });
        if(!sub)continue;
        const overlapStart=Math.max(new Date(sub.starts_at).getTime(),outageStart);
        const overlapEnd=Math.min(new Date(sub.ends_at).getTime(),outageEnd);
        const days=Math.max(1,Math.ceil((overlapEnd-overlapStart)/DAY_MS));
        eligible.push({id:event.id,title:event.title,details:event.details,starts_at:event.starts_at,ends_at:event.ends_at,days_restored:days});
      }
      return json(res,200,{outages:eligible});
    }
    if(req.method==='POST'){
      const input=await body(req),outageId=String(input.outageId||'');
      if(!outageId)return json(res,400,{error:'Outage ID is required.'});
      const {data,error}=await supabase.rpc('aj_claim_outage_recovery',{p_user_id:user.id,p_outage_id:outageId});
      if(error)throw error;
      if(data?.ok)return json(res,200,{ok:true,daysRestored:Number(data.days_restored||0),newEndsAt:data.new_ends_at});
      const reasons={
        outage_unavailable:'This recovery offer is no longer available.',
        already_claimed:'You have already restored days for this service interruption.',
        no_eligible_paid_subscription:'Only users with a verified paid plan active on the day the service interruption began qualify.',
        no_eligible_paid_subscription_on_outage_day:'Only users with a verified paid plan purchased from 26 to 29 December qualify.',
        no_eligible_paid_subscription_on_recovery_window:'Only users with a verified paid plan purchased from 26 to 29 December qualify.',
        no_overlap:'Your paid subscription did not overlap this service interruption.',
        no_outage_time_to_restore:'Your paid subscription did not lose any service time during this interruption.'
      };
      return json(res,409,{error:reasons[data?.reason]||'You are not eligible for this recovery.'});
    }
    return json(res,405,{error:'Method not allowed.'});
  }catch(error){
    console.error('AJ TV outage recovery:',error);
    return json(res,500,{error:'Outage recovery is temporarily unavailable.'});
  }
}
