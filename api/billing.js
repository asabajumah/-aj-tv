import {db,json,body,userFromRequest,plans,addDays,latestSubscription,activeEntitlement,getPlans} from '../lib/aj.js';
import crypto from 'node:crypto';

let fxCache=null;
async function ugxToUsdRate(){
  if(fxCache&&Date.now()-fxCache.at<60*60*1000)return fxCache.rate;
  const response=await fetch('https://open.er-api.com/v6/latest/UGX',{headers:{Accept:'application/json'}});
  const data=await response.json().catch(()=>({}));
  const rate=Number(data?.rates?.USD);
  const updated=Number(data?.time_last_update_unix||0)*1000;
  if(!response.ok||data?.result!=='success'||!Number.isFinite(rate)||rate<=0||!updated||Date.now()-updated>48*60*60*1000)throw new Error('Live UGX/USD exchange rate is temporarily unavailable. Please try again later.');
  fxCache={rate,at:Date.now()};return rate;
}
const usdAmount=(ugx,rate)=>Math.round((Number(ugx)*rate+Number.EPSILON)*100)/100;

export default async function handler(req,res){
  try{
    const supabase=db();
    const action=String(req.query?.action||'');
    if(req.method==='GET'&&action==='plans')return json(res,200,{plans:await getPlans(supabase)});
    if(req.method==='POST'&&(action==='jpesa-callback'||action==='jjuma-webhook')){
      const payload=await body(req);
      const eventData=payload?.data&&typeof payload.data==='object'?payload.data:payload;
      const metadata=eventData?.metadata||payload?.metadata||{};
      const tx=String(metadata.aj_tv_tx_ref||eventData.external_order_id||payload.external_order_id||eventData.merchant_reference||payload.merchant_reference||eventData.tx_ref||payload.tx_ref||'');
      if(!tx.startsWith('AJTV-'))return json(res,200,{ok:true,ignored:true});
      // Webhook payloads only wake up the authenticated status checker. A subscription
      // is never activated from a callback; the server verifies the transaction with JJuma.
      const update=await supabase.from('aj_payments').update({status:'review_required',callback_payload:payload}).eq('tx_ref',tx).in('status',['pending','review_required']).select('tx_ref').maybeSingle();
      if(update.error)return json(res,500,{ok:false,error:'Could not record payment notification'});
      return json(res,200,{ok:true,received:!!update.data});
    }
    const user=await userFromRequest(req,supabase);
    if(!user)return json(res,401,{error:'Sign in required'});
    if(req.method==='POST'&&action==='payment-choice'){
      const input=await body(req),tx=String(input.tx_ref||''),choice=String(input.choice||'');
      if(!tx||!['cancel','pay'].includes(choice))return json(res,400,{error:'Choose cancel or pay and provide the payment reference.'});
      const {data:payment,error}=await supabase.from('aj_payments').select('tx_ref,status,request_response').eq('tx_ref',tx).eq('user_id',user.id).maybeSingle();
      if(error)return json(res,500,{error:'Could not load this payment.'});
      if(!payment)return json(res,404,{error:'Payment not found.'});
      if(choice==='cancel'){
        if(payment.status==='verified')return json(res,409,{error:'This payment is already completed.'});
        if(payment.status==='cancelled')return json(res,200,{ok:true,status:'cancelled'});
        if(!['pending','review_required','failed'].includes(payment.status))return json(res,409,{error:'This payment cannot be cancelled in its current state.'});
        const {data:cancelled,error:cancelError}=await supabase.from('aj_payments').update({status:'cancelled'}).eq('tx_ref',tx).eq('user_id',user.id).in('status',['pending','review_required','failed']).select('tx_ref').maybeSingle();
        if(cancelError)return json(res,500,{error:'Could not cancel this payment.'});
        if(!cancelled)return json(res,409,{error:'Payment status changed. Refresh your payment status and try again.'});
        return json(res,200,{ok:true,status:'cancelled'});
      }
      if(!['pending','review_required','failed'].includes(payment.status))return json(res,409,{error:payment.status==='cancelled'?'This payment was cancelled. Start a new payment instead.':'This payment is no longer available to resume.'});
      let saved={};try{saved=typeof payment.request_response==='string'?JSON.parse(payment.request_response):(payment.request_response||{})}catch{}
      const checkoutUrl=String(saved.checkout_url||'');
      let checkout;try{checkout=new URL(checkoutUrl)}catch{return json(res,409,{error:'The original checkout link is unavailable. Please start a new payment.'});}
      if(checkout.protocol!=='https:'||checkout.hostname!=='pay.jjuma.com')return json(res,409,{error:'The saved checkout link is not valid. Please start a new payment.'});
      if(payment.status!=='pending'){
        const {error:resumeError}=await supabase.from('aj_payments').update({status:'pending'}).eq('tx_ref',tx).eq('user_id',user.id).eq('status','review_required');
        if(resumeError)return json(res,500,{error:'Could not resume this payment.'});
      }
      return json(res,200,{ok:true,status:'pending',payment_url:checkout.toString()});
    }
    if(req.method==='GET'&&action==='payment-status'){
      const tx=String(req.query?.tx_ref||'');if(!tx)return json(res,400,{error:'Missing payment reference.'});
      const {data:payment,error}=await supabase.from('aj_payments').select('tx_ref,status,plan_code,amount_ugx,amount,currency,exchange_rate,created_at,request_response').eq('tx_ref',tx).eq('user_id',user.id).maybeSingle();
      if(error)return json(res,500,{error:'Could not check payment status.'});
      if(!payment)return json(res,404,{error:'Payment reference not found.'});
      if(['pending','review_required'].includes(payment.status)){
        let saved={};try{saved=typeof payment.request_response==='string'?JSON.parse(payment.request_response):(payment.request_response||{})}catch{}
        const transactionId=String(saved.jjuma_transaction_id||'');
        if(transactionId&&process.env.JJUMA_SECRET_KEY){
          const vr=await fetch('https://api.jjuma.com/api/v1/payments/verify/'+encodeURIComponent(transactionId),{headers:{Authorization:'Bearer '+process.env.JJUMA_SECRET_KEY,Accept:'application/json'}});
          const vd=await vr.json().catch(()=>({}));
          const verified=vd?.data||{};
          const expectedCurrency=String(payment.currency||'UGX').toUpperCase();
          const expectedAmount=Number(payment.amount??payment.amount_ugx);
          if(vr.ok&&verified.status==='successful'&&Math.abs(Number(verified.amount)-expectedAmount)<0.005&&String(verified.currency||'').toUpperCase()===expectedCurrency){
            const {data:claimed}=await supabase.from('aj_payments').update({status:'processing'}).eq('tx_ref',tx).eq('user_id',user.id).in('status',['pending','review_required']).select('tx_ref').maybeSingle();
            if(claimed){
              const current=await latestSubscription(supabase,user.id);
              const now=new Date().toISOString();
              const plan=(await getPlans(supabase))[payment.plan_code];
              if(!plan){await supabase.from('aj_payments').update({status:'review_required'}).eq('tx_ref',tx);return json(res,200,{status:'review_required',active:false});}
              const subscriptionRow={user_id:user.id,payment_id:payment.id,plan_code:payment.plan_code,status:payment.plan_code==='lifetime'?'lifetime':'active',starts_at:now,ends_at:plan.days===null?null:addDays(now,Number(plan.days)+Math.max(0,Number(payment.bonus_days||0))),bonus_downloads:Math.max(0,Number(payment.bonus_downloads||0))};
              const {error:subError}=await supabase.from('aj_subscriptions').insert(subscriptionRow);
              if(subError){await supabase.from('aj_payments').update({status:'review_required'}).eq('tx_ref',tx);return json(res,200,{status:'review_required',active:false});}
              await supabase.from('aj_payments').update({status:'verified',verified_at:now,request_response:JSON.stringify({...saved,verified_status:'successful'})}).eq('tx_ref',tx);
            }
          }else if(vr.ok&&['failed','cancelled','refunded','reversed'].includes(String(verified.status||''))){
            await supabase.from('aj_payments').update({status:verified.status}).eq('tx_ref',tx).in('status',['pending','review_required']);
          }
        }
      }
      const {data:updated}=await supabase.from('aj_payments').select('tx_ref,status,plan_code,amount_ugx,amount,currency,exchange_rate,created_at').eq('tx_ref',tx).eq('user_id',user.id).maybeSingle();
      const subscription=await latestSubscription(supabase,user.id);
      return json(res,200,{status:updated?.status||payment.status,active:updated?.status==='verified'&&activeEntitlement(subscription),payment:updated||payment,subscription:updated?.status==='verified'?subscription:null});
    }
    if(req.method==='GET'&&action==='me'){
      const [sub,currentPlans,adSettingResult,paymentsResult,profileResult,referralsResult,daysEarnedResult,savingsResult,fxRateResult,couponsResult]=await Promise.all([
        latestSubscription(supabase,user.id),
        getPlans(supabase),
        supabase.from('aj_app_settings').select('setting_value').eq('setting_key','ads_enabled').maybeSingle(),
        supabase.from('aj_payments').select('id,tx_ref,plan_code,amount_ugx,list_price_ugx,discount_ugx,coupon_code,amount,currency,exchange_rate,status,created_at').eq('user_id',user.id).order('created_at',{ascending:false}).limit(20),
        supabase.from('aj_profiles').select('display_name,phone,avatar_url,referral_code,onboarding_completed_at').eq('user_id',user.id).maybeSingle(),
        supabase.from('aj_referrals').select('status').eq('referrer_id',user.id),
        supabase.from('aj_referral_rewards').select('id',{count:'exact',head:true}).eq('referrer_id',user.id),
        supabase.from('aj_payments').select('discount_ugx').eq('user_id',user.id).eq('status','verified'),
        ugxToUsdRate().then(rate=>({rate})).catch(()=>({rate:null})),
        supabase.from('aj_coupons').select('id,code,description,discount_percent,allowed_plan_codes,starts_at,expires_at,max_redemptions,bonus_days,bonus_downloads').eq('is_active',true).order('created_at',{ascending:false})
      ]);
      const adSetting=adSettingResult.data, payments=paymentsResult.data, profile=profileResult.data, referrals=referralsResult.data, daysEarned=daysEarnedResult.count, totalSavedUgx=(savingsResult.data||[]).reduce((sum,p)=>sum+Number(p.discount_ugx||0),0), fxRate=fxRateResult.rate;
      const referralCode=profile?.referral_code||user.id.slice(0,8);
      if(couponsResult.error)throw couponsResult.error;
      const nowMs=Date.now();
      const eligibleCoupons=(couponsResult.data||[]).filter(c=>
        (!c.starts_at||new Date(c.starts_at).getTime()<=nowMs)&&
        (!Array.isArray(c.allowed_plan_codes)||!c.allowed_plan_codes.length||Object.keys(currentPlans).some(k=>c.allowed_plan_codes.includes(k)))
      );
      const couponsWithUsage=await Promise.all(eligibleCoupons.map(async c=>{
        const [{count:used},{count:personalUsed}]=await Promise.all([
          supabase.from('aj_payments').select('id',{count:'exact',head:true}).eq('coupon_id',c.id).eq('status','verified'),
          supabase.from('aj_payments').select('id',{count:'exact',head:true}).eq('coupon_id',c.id).eq('user_id',user.id).eq('status','verified')
        ]);
        return {...c,used_count:used||0,already_used:Number(personalUsed||0)>0};
      }));
      const publicCoupons=couponsWithUsage.filter(c=>
        (!c.expires_at||new Date(c.expires_at).getTime()>nowMs)&&
        !c.already_used&&(!c.max_redemptions||c.used_count<Number(c.max_redemptions))
      );
      const expiredCoupons=couponsWithUsage.filter(c=>!!c.expires_at&&new Date(c.expires_at).getTime()<=nowMs);
      const premiumAccess=activeEntitlement(sub);
      const adFree=premiumAccess&&(['one_month','six_months','one_year'].includes(sub?.plan_code)||sub?.plan_code==='lifetime'||sub?.status==='lifetime');
      return json(res,200,{user:{id:user.id,email:user.email,phone:user.phone,created_at:user.created_at},profile:profile||{},isNewUser:!profile?.onboarding_completed_at,onboardingCompleted:!!profile?.onboarding_completed_at,referral:{code:referralCode,link:(process.env.APP_BASE_URL||'https://radio.asabajumah.top')+'/?ref='+encodeURIComponent(referralCode),confirmed:(referrals||[]).filter(x=>x.status==='confirmed').length,daysEarned:daysEarned||0},subscription:sub,premiumAccess,adFree,adsEnabled:adSetting?.setting_value!==false,plans:currentPlans,coupons:publicCoupons,expiredCoupons,cardPrices:fxRate?Object.fromEntries(Object.entries(currentPlans).map(([code,plan])=>[code,usdAmount(plan.price,fxRate)])):null,ugxUsdRate:fxRate,totalSavedUgx,payments:payments||[]});
    }
    if(req.method==='POST'&&action==='complete-onboarding'){
      const now=new Date().toISOString();
      const {error}=await supabase.from('aj_profiles').upsert({user_id:user.id,onboarding_completed_at:now},{onConflict:'user_id'});
      if(error)return json(res,500,{error:'Could not save your welcome setup.'});
      return json(res,200,{ok:true,onboardingCompleted:true});
    }
    if(req.method==='POST'&&action==='pay'){
      const input=await body(req);const planCode=String(input.planCode||'');const currentPlans=await getPlans(supabase);const plan=currentPlans[planCode];
      if(!plan)return json(res,400,{error:'Choose a valid plan.'});
      const paymentMethod=String(input.paymentMethod||'mobile_money');
      if(!['mobile_money','card'].includes(paymentMethod))return json(res,400,{error:'Choose mobile money or card.'});
      let phone=null;
      if(paymentMethod==='mobile_money'){
        const rawPhone=String(input.phone||'').trim();
        const digits=rawPhone.replace(/\D/g,'');
        if(/^0[37]\d{8}$/.test(digits))phone='+256'+digits.slice(1);
        else if(/^256[37]\d{8}$/.test(digits))phone='+'+digits;
        else if(/^[37]\d{8}$/.test(digits))phone='+256'+digits;
        else return json(res,400,{error:'Enter a valid Uganda mobile number, for example 0771234567 or 256771234567.'});
      }
      const secret=process.env.JJUMA_SECRET_KEY;
      if(!secret)return json(res,503,{error:'JJuma is not connected yet. Add JJUMA_SECRET_KEY to Vercel environment variables.'});
      const tx='AJTV-'+crypto.randomUUID();
      const base=(process.env.APP_BASE_URL||'https://radio.asabajumah.top').replace(/\/$/,'');
      const callback=base+'/?payment=return&tx_ref='+encodeURIComponent(tx);
      let coupon=null,discountUgx=0,bonusDays=0,bonusDownloads=0;
      const couponCode=String(input.couponCode||'').trim().toUpperCase();
      if(couponCode){
        const {data:found,error:couponError}=await supabase.from('aj_coupons').select('*').ilike('code',couponCode).maybeSingle();if(couponError)throw couponError;
        if(!found||!found.is_active)return json(res,400,{error:'This coupon code is invalid or inactive.'});
        const now=Date.now();if(found.starts_at&&new Date(found.starts_at).getTime()>now)return json(res,400,{error:'This coupon is not active yet.'});
        if(found.expires_at&&new Date(found.expires_at).getTime()<=now)return json(res,400,{error:'This coupon has expired.'});
        if(Array.isArray(found.allowed_plan_codes)&&found.allowed_plan_codes.length&&!found.allowed_plan_codes.includes(planCode))return json(res,400,{error:'This coupon is not valid for the selected plan.'});
        const {count:used,error:usageError}=await supabase.from('aj_payments').select('id',{count:'exact',head:true}).eq('coupon_id',found.id).eq('status','verified');if(usageError)throw usageError;
        if(found.max_redemptions&&Number(used||0)>=Number(found.max_redemptions))return json(res,400,{error:'This coupon has reached its redemption limit.'});
        const {count:personalUsed,error:personalError}=await supabase.from('aj_payments').select('id',{count:'exact',head:true}).eq('coupon_id',found.id).eq('user_id',user.id).eq('status','verified');if(personalError)throw personalError;
        if(Number(personalUsed||0)>0)return json(res,400,{error:'You have already used this coupon.'});
        coupon=found;discountUgx=Math.min(Math.max(0,Number(plan.price)-1),Math.round(Number(plan.price)*Number(found.discount_percent||0)/100));
        bonusDays=Math.max(0,Number(found.bonus_days||0));bonusDownloads=Math.max(0,Number(found.bonus_downloads||0));
      }
      const payableUgx=Math.max(1,Number(plan.price)-discountUgx);
      let chargeAmount=payableUgx,currency='UGX',exchangeRate=null;
      if(paymentMethod==='card'){
        try{exchangeRate=await ugxToUsdRate();chargeAmount=usdAmount(payableUgx,exchangeRate);currency='USD';}
        catch(error){return json(res,503,{error:error.message||'Could not get the current UGX/USD exchange rate.'});}
        if(chargeAmount<0.01)return json(res,400,{error:'The converted USD amount is below the minimum charge.'});
      }
      const {error:insertError}=await supabase.from('aj_payments').insert({user_id:user.id,tx_ref:tx,plan_code:planCode,amount_ugx:payableUgx,list_price_ugx:plan.price,discount_ugx:discountUgx,coupon_code:couponCode||null,coupon_id:coupon?.id||null,bonus_days:bonusDays,bonus_downloads:bonusDownloads,amount:chargeAmount,currency,exchange_rate:exchangeRate,phone,status:'pending'});
      if(insertError)return json(res,500,{error:'Could not create payment record.'});
      const response=await fetch('https://api.jjuma.com/api/v1/payments/create',{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({amount:chargeAmount,currency,description:'AJ TV '+plan.label,customer_name:user.user_metadata?.full_name||user.email||'AJ TV customer',customer_email:user.email||undefined,...(phone?{customer_phone:phone}:{}),payment_method:paymentMethod,external_order_id:tx,idempotency_key:tx,redirect_url:callback,cancel_redirect_url:callback,webhook_url:base+'/api/billing?action=jjuma-webhook',metadata:{aj_tv_user_id:user.id,plan_code:planCode,aj_tv_tx_ref:tx,payment_method:paymentMethod}})});
      const result=await response.json().catch(()=>({}));
      const paymentUrl=result?.data?.payment_url||result?.data?.checkout_url;
      const transactionId=result?.data?.transaction_id;
      if(!response.ok||!transactionId||!paymentUrl){
        await supabase.from('aj_payments').update({status:'failed',request_response:JSON.stringify({provider:'jjuma',error:result?.message||result?.detail||'JJuma could not create checkout.'})}).eq('tx_ref',tx);
        return json(res,response.status>=400&&response.status<600?response.status:502,{error:result?.message||result?.detail||'JJuma could not create the payment. Check that '+currency+' and the selected payment method are enabled on your JJuma account.'});
      }
      let checkout;try{checkout=new URL(paymentUrl)}catch{return json(res,502,{error:'JJuma returned an invalid checkout link.'});}
      if(checkout.protocol!=='https:'||checkout.hostname!=='pay.jjuma.com')return json(res,502,{error:'JJuma returned an untrusted checkout link.'});
      await supabase.from('aj_payments').update({provider_reference:transactionId,request_response:JSON.stringify({provider:'jjuma',jjuma_transaction_id:transactionId,checkout_url:checkout.toString(),reference:result?.data?.reference||null,currency,amount:chargeAmount,amount_ugx:payableUgx,list_price_ugx:plan.price,discount_ugx:discountUgx,coupon_code:couponCode||null,bonus_days:bonusDays,bonus_downloads:bonusDownloads,exchange_rate:exchangeRate})}).eq('tx_ref',tx);
      return json(res,200,{ok:true,tx_ref:tx,status:'pending',payment_url:checkout.toString(),currency,amount:chargeAmount,amount_ugx:payableUgx,list_price_ugx:plan.price,discount_ugx:discountUgx,coupon_code:couponCode||null,bonus_days:bonusDays,bonus_downloads:bonusDownloads,exchange_rate:exchangeRate,message:discountUgx?'Coupon applied. You save UGX '+discountUgx.toLocaleString()+'. Continue to JJuma checkout.':'Continue to JJuma checkout. Your AJ TV plan activates only after payment verification.'});
    }
    return json(res,405,{error:'Unsupported action'});
  }catch(e){return json(res,500,{error:e.message||'Server error'});}
}
