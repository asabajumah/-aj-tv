import {createHmac,timingSafeEqual} from 'node:crypto';

const MAX_BODY=20*1024;
const MAX_CLOCK_SKEW_SECONDS=300;

function sendJson(res,status,payload){
  res.statusCode=status;
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readRawBody(req){
  if(req.body&&typeof req.body==='string')return req.body;
  if(Buffer.isBuffer(req.body))return req.body.toString('utf8');
  const chunks=[];let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    if(size>MAX_BODY)throw Object.assign(new Error('Request body too large'),{statusCode:413});
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function verifySupabaseHook(raw,headers,secret){
  const id=headers['webhook-id'],timestamp=headers['webhook-timestamp'],signature=headers['webhook-signature'];
  if(!id||!timestamp||!signature)throw Object.assign(new Error('Missing signed webhook headers'),{statusCode:401});
  const seconds=Number(timestamp);
  if(!Number.isFinite(seconds)||Math.abs(Date.now()/1000-seconds)>MAX_CLOCK_SKEW_SECONDS)
    throw Object.assign(new Error('Webhook timestamp expired'),{statusCode:401});
  const encoded=secret.replace(/^v1,whsec_/,'');
  const key=Buffer.from(encoded,'base64');
  if(!key.length)throw Object.assign(new Error('Invalid hook secret configuration'),{statusCode:500});
  const expected=createHmac('sha256',key).update(id+'.'+timestamp+'.'+raw,'utf8').digest();
  const valid=signature.split(' ').some(part=>{
    const value=part.split(',');if(value.length!==2||value[0]!=='v1')return false;
    try{const actual=Buffer.from(value[1],'base64');return actual.length===expected.length&&timingSafeEqual(actual,expected)}catch{return false}
  });
  if(!valid)throw Object.assign(new Error('Invalid webhook signature'),{statusCode:401});
}

export const config={api:{bodyParser:false}};

export default async function handler(req,res){
  if(req.method!=='POST'){res.setHeader('Allow','POST');return sendJson(res,405,{error:'Method not allowed'});}
  try{
    const apiKey=process.env.WEBEX_INTERACT_API_KEY;
    const sender=process.env.WEBEX_INTERACT_SENDER;
    const hookSecret=process.env.SEND_SMS_HOOK_SECRET;
    if(!apiKey||!sender||!hookSecret)return sendJson(res,503,{error:'SMS hook is not configured. Set WEBEX_INTERACT_API_KEY, WEBEX_INTERACT_SENDER and SEND_SMS_HOOK_SECRET.'});
    const raw=await readRawBody(req);
    verifySupabaseHook(raw,req.headers,hookSecret);
    let event;
    try{event=JSON.parse(raw)}catch{return sendJson(res,400,{error:'Invalid JSON payload'});}
    const phone=String(event?.user?.phone||'').trim();
    const otp=String(event?.sms?.otp||'').trim();
    if(!/^\+[1-9]\d{7,14}$/.test(phone)||!/^\d{4,10}$/.test(otp))return sendJson(res,400,{error:'Supabase hook payload is missing a valid phone number or OTP.'});

    const response=await fetch('https://api.webexinteract.com/v1/sms/',{
      method:'POST',
      headers:{'X-AUTH-KEY':apiKey,'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({
        message_body:'Your AJ TV verification code is '+otp+'. It expires soon. Do not share this code.',
        from:sender,
        to:[{phone:[phone]}]
      })
    });
    const rawResult=await response.text();
    let result={};try{result=rawResult?JSON.parse(rawResult):{}}catch{}
    const messages=Array.isArray(result.messages)?result.messages:[];
    const accepted=response.ok&&messages.some(item=>item.status==='queued'||item.status==='validated');
    if(!accepted){
      const reason=result.errors?.map(item=>item.message).filter(Boolean).join('; ')||result.message||'SMS provider rejected the request.';
      return sendJson(res,502,{error:'Webex Interact could not accept the verification SMS.',details:reason});
    }
    res.statusCode=200;
    res.end();
  }catch(error){
    const status=Number(error.statusCode)||500;
    return sendJson(res,status,{error:status>=500?'SMS delivery service error. Check Vercel function logs and provider settings.':error.message});
  }
}
