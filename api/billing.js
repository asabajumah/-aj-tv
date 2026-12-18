import {db,json,body,userFromRequest,plans,addDays,latestSubscription,activeEntitlement,getPlans} from '../lib/aj.js';
import crypto from 'node:crypto';

export default async function handler(req,res){
  try{
    const supabase=db();
    const action=String(req.query?.action||'');
    if(req.method==='GET'&&action==='plans')return json(res,200,{plans:await getPlans(supabase)});
    if(req.method==='POST'&&action==='intasend-webhook'){
      const payload=await body(req);
      const challenge=String(process.env.INTASEND_WEBHOOK_CHALLENGE||'');
      const supplied=String(payload.challenge||'');
      if(!challenge||!supplied||supplied.length!==challenge.length||!crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(challenge)))return json(res,403,{ok:false,error:'Invalid webhook challenge'});
      if(payload.topic!=='collection_event'||!payload.invoice_id)return json(res,200,{ok:true,ignored:true});
      const secret=process.env.INTASEND_SECRET_KEY;
      if(!secret)return json(res,503,{ok:false,error:'IntaSend verification is not configured'});
      const verify=await fetch('https://api.intasend.com/api/v1/payment/status/',{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({invoice_id:String(payload.invoice_id)})});
      const verified=await verify.json().catch(()=>({}));
      const invoice=verified.invoice;
      if(!verify.ok||!invoice)return json(res,400,{ok:false,error:'Could not verify IntaSend invoice'});
      const tx=String(invoice.api_ref||'');
      if(!tx.startsWith('AJTV-'))return json(res,200,{ok:true,ignored:true});
      const {data:payment,error}=await supabase.from('aj_payments').select('*').eq('tx_ref',tx).maybeSingle();
      if(error)return json(res,500,{ok:false,error:'Could not locate AJ TV payment'});
      if(!payment)return json(res,200,{ok:true,ignored:true});
      if(invoice.currency!=='UGX'||Math.round(Number(invoice.value)*100)!==Math.round(Number(payment.amount_ugx)*100))return json(res,400,{ok:false,error:'Payment amount or currency mismatch'});
      if(invoice.state==='COMPLETE'&&payment.status!=='verified'){
        const {data:claimed,error:updateError}=await supabase.from('aj_payments').update({status:'verified',provider_reference:String(invoice.provider_ref||invoice.invoice_id),verified_at:new Date().toISOString(),callback_payload:invoice}).eq('tx_ref',tx).eq('status','pending').select('id').maybeSingle();
        if(updateError)return json(res,500,{ok:false,error:'Could not confirm payment'});
        if(!claimed)return json(res,200,{ok:true,duplicate:true});
        const now=new Date().toISOString();
        const plan=(await getPlans(supabase))[payment.plan_code];
        if(plan){
          const {error:subError}=await supabase.from('aj_subscriptions').insert({user_id:payment.user_id,plan_code:payment.plan_code,status:payment.plan_code==='lifetime'?'lifetime':'active',starts_at:now,ends_at:plan.days?addDays(now,plan.days):null});
          if(subError)return json(res,500,{ok:false,error:'Payment verified but subscription activation needs review'});
        }
      }else if(['FAILED','CANCELED'].includes(invoice.state)){
        await supabase.from('aj_payments').update({status:'failed',provider_reference:String(invoice.provider_ref||invoice.invoice_id),callback_payload:invoice}).eq('tx_ref',tx).eq('status','pending');
      }
      return json(res,200,{ok:true,received:true});
    }
    if(req.method==='POST'&&action==='jpesa-callback'){
      const payload=await body(req);
      const tx=String(payload.tx||payload.transaction||payload.reference||'');
      if(!tx)return json(res,400,{ok:false,error:'Missing transaction reference'});
      // A callback is only evidence to review. It does NOT activate a subscription.
      const {error}=await supabase.from('aj_payments').update({status:'review_required',callback_payload:payload}).eq('tx_ref',tx);
      if(error)return json(res,500,{ok:false,error:'Could not record callback'});
      return json(res,200,{ok:true,received:true});
    }
    const user=await userFromRequest(req,supabase);
    if(!user)return json(res,401,{error:'Sign in required'});
    if(req.method==='GET'&&action==='payment-status'){const tx=String(req.query?.tx_ref||'');if(!tx)return json(res,400,{error:'Missing payment reference.'});const {data:payment,error}=await supabase.from('aj_payments').select('tx_ref,status,plan_code,amount_ugx,created_at').eq('tx_ref',tx).eq('user_id',user.id).maybeSingle();if(error)return json(res,500,{error:'Could not check payment status.'});if(!payment)return json(res,404,{error:'Payment reference not found.'});const subscription=await latestSubscription(supabase,user.id);return json(res,200,{status:payment.status,active:payment.status==='verified'&&activeEntitlement(subscription),payment,subscription:payment.status==='verified'?subscription:null})}
    if(req.method==='GET'&&action==='me'){
      const [sub,currentPlans,adSettingResult,paymentsResult,profileResult,referralsResult,daysEarnedResult]=await Promise.all([
        latestSubscription(supabase,user.id),
        getPlans(supabase),
        supabase.from('aj_app_settings').select('setting_value').eq('setting_key','ads_enabled').maybeSingle(),
        supabase.from('aj_payments').select('id,tx_ref,plan_code,amount_ugx,status,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(20),
        supabase.from('aj_profiles').select('display_name,phone,avatar_url,referral_code,onboarding_completed_at').eq('user_id',user.id).maybeSingle(),
        supabase.from('aj_referrals').select('status').eq('referrer_id',user.id),
        supabase.from('aj_referral_rewards').select('id',{count:'exact',head:true}).eq('referrer_id',user.id)
      ]);
      const adSetting=adSettingResult.data, payments=paymentsResult.data, profile=profileResult.data, referrals=referralsResult.data, daysEarned=daysEarnedResult.count;
      const referralCode=profile?.referral_code||user.id.slice(0,8);
      const premiumAccess=activeEntitlement(sub);
      const adFree=premiumAccess&&(['one_month','six_months','one_year'].includes(sub?.plan_code)||sub?.plan_code==='lifetime'||sub?.status==='lifetime');
      return json(res,200,{user:{id:user.id,email:user.email,phone:user.phone,created_at:user.created_at},profile:profile||{},isNewUser:!profile?.onboarding_completed_at,onboardingCompleted:!!profile?.onboarding_completed_at,referral:{code:referralCode,link:(process.env.APP_BASE_URL||'https://radio.asabajumah.top')+'/?ref='+encodeURIComponent(referralCode),confirmed:(referrals||[]).filter(x=>x.status==='confirmed').length,daysEarned:daysEarned||0},subscription:sub,premiumAccess,adFree,adsEnabled:adSetting?.setting_value!==false,plans:currentPlans,payments:payments||[]});
    }
    if(req.method==='POST'&&action==='complete-onboarding'){
      const now=new Date().toISOString();
      const {error}=await supabase.from('aj_profiles').upsert({user_id:user.id,onboarding_completed_at:now},{onConflict:'user_id'});
      if(error)return json(res,500,{error:'Could not save your welcome setup.'});
      return json(res,200,{ok:true,onboardingCompleted:true});
    }
    if(req.method==='POST'&&action==='trial'){
      const input=await body(req);const planCode=String(input.planCode||'one_month');
      const currentPlans=await getPlans(supabase);
      if(!currentPlans[planCode])return json(res,400,{error:'Choose a valid plan.'});
      const existing=await latestSubscription(supabase,user.id);
      if(activeEntitlement(existing))return json(res,409,{error:'Your account already has an active subscription or trial.'});
      const {error:claimError}=await supabase.from('aj_trial_claims').insert({user_id:user.id});
      if(claimError)return json(res,409,{error:'This account has already used its free trial.'});
      const now=new Date().toISOString();
      const {data,error}=await supabase.from('aj_subscriptions').insert({user_id:user.id,plan_code:planCode,status:'trialing',starts_at:now,ends_at:addDays(now,1)}).select().single();
      if(error)return json(res,500,{error:'Could not start trial. Please contact support.'});
      return json(res,200,{ok:true,subscription:data,message:'Your one-day free trial has started.'});
    }
    if(req.method==='POST'&&action==='intasend-checkout'){
      const input=await body(req);const planCode=String(input.planCode||'');const currentPlans=await getPlans(supabase);const plan=currentPlans[planCode];
      if(!plan)return json(res,400,{error:'Choose a valid plan.'});
      if(Number(plan.price)<500)return json(res,400,{error:'IntaSend Uganda checkout starts at UGX 500. Choose the 1 Week plan or use JJuma Global Pay for this plan.'});
      const publicKey=process.env.INTASEND_PUBLISHABLE_KEY;
      if(!publicKey)return json(res,503,{error:'IntaSend is not connected yet. Add the publishable key in Vercel environment variables.'});
      const tx='AJTV-'+crypto.randomUUID();
      const phone=String(input.phone||'').replace(/[^0-9]/g,'');
      const email=String(user.email||'');
      const checkoutResponse=await fetch('https://api.intasend.com/api/v1/checkout/',{method:'POST',headers:{'X-IntaSend-Public-API-Key':publicKey,'Content-Type':'application/json'},body:JSON.stringify({amount:String(plan.price),currency:'UGX',country:'UG',phone_number:phone||undefined,email:email||undefined,api_ref:tx,unique_api_ref:true,redirect_url:(process.env.APP_BASE_URL||'https://radio.asabajumah.top')+'/?payment=return&ref='+encodeURIComponent(tx),host:process.env.APP_BASE_URL||'https://radio.asabajumah.top',channel:'MOBILE',is_mobile:true})});
      const checkout=await checkoutResponse.json().catch(()=>({}));
      if(!checkoutResponse.ok||!checkout.url)return json(res,502,{error:checkout.detail||checkout.errors?.[0]?.detail||'IntaSend could not create checkout. Check your account and API key.'});
      const {error:insertError}=await supabase.from('aj_payments').insert({user_id:user.id,tx_ref:tx,plan_code:planCode,amount_ugx:plan.price,phone:phone||null,status:'pending',provider:'intasend',request_response:JSON.stringify({provider:'intasend',checkout_id:checkout.id,signature:checkout.signature,tracking_id:checkout.tracking_id||null}).slice(0,4000)});
      if(insertError)return json(res,500,{error:'Could not create payment record.'});
      return json(res,200,{ok:true,provider:'intasend',tx_ref:tx,checkout_url:checkout.url,message:'Continue to IntaSend checkout and choose MTN or Airtel.'});
    }
    if(req.method==='POST'&&action==='pay'){
      const input=await body(req);const planCode=String(input.planCode||'');const currentPlans=await getPlans(supabase);const plan=currentPlans[planCode];
      if(!plan)return json(res,400,{error:'Choose a valid plan.'});
      const phone=String(input.phone||'').replace(/[^0-9+]/g,'');
      if(!phone)return json(res,400,{error:'Enter your mobile-money phone number.'});
      const apiKey=process.env.JPESA_API_KEY;
      if(!apiKey)return json(res,503,{error:'JPesa is not connected yet. Payment setup will be enabled after merchant credentials are added.'});
      const tx='AJTV-'+crypto.randomUUID();
      const callback=new URL('/api/billing?action=jpesa-callback',process.env.APP_BASE_URL||'https://www.asabajumah.top').href;
      const xml='<?xml version="1.0" encoding="ISO-8859-1"?><g7bill><_key_>'+apiKey+'</_key_><cmd>account</cmd><action>credit</action><pt>mm</pt><mobile>'+phone+'</mobile><amount>'+plan.price+'</amount><callback>'+callback+'</callback><tx>'+tx+'</tx><description>AJ TV '+plan.label+'</description></g7bill>';
      const {error:insertError}=await supabase.from('aj_payments').insert({user_id:user.id,tx_ref:tx,plan_code:planCode,amount_ugx:plan.price,phone,status:'pending'});
      if(insertError)return json(res,500,{error:'Could not create payment record.'});
      const response=await fetch('https://jpesa.com/api/',{method:'POST',headers:{'Content-Type':'text/xml'},body:xml});
      const raw=await response.text();
      await supabase.from('aj_payments').update({request_response:raw.slice(0,4000)}).eq('tx_ref',tx);
      return json(res,200,{ok:true,tx_ref:tx,status:'pending',provider_response:raw,message:'Payment request submitted. Access is enabled only after JPesa payment verification.'});
    }
    return json(res,405,{error:'Unsupported action'});
  }catch(e){return json(res,500,{error:e.message||'Server error'});}
}
