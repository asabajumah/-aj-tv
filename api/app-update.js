// AJ TV update metadata and APK proxy. Set GITHUB_TOKEN in Vercel before making the repository private.
const OWNER='asabajumah';
const REPO='-aj-tv';
const API='https://api.github.com';
function githubHeaders(accept='application/vnd.github+json'){
  const headers={Accept:accept,'X-GitHub-Api-Version':'2022-11-28','User-Agent':'AJ-TV-Updater'};
  if(process.env.GITHUB_TOKEN)headers.Authorization='Bearer '+process.env.GITHUB_TOKEN;
  return headers;
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store, max-age=0');
  try{
    const releaseResponse=await fetch(API+'/repos/'+OWNER+'/'+REPO+'/releases/latest',{headers:githubHeaders()});
    if(!releaseResponse.ok)throw new Error('Update service returned HTTP '+releaseResponse.status);
    const release=await releaseResponse.json();
    const apk=(release.assets||[]).find(asset=>asset.name==='AJ TV.apk');
    if(!apk){res.status(404).json({error:'Latest AJ TV APK is not available.'});return;}
    if(req.query?.download==='1'){
      const fileResponse=await fetch(apk.url,{headers:githubHeaders('application/octet-stream')});
      if(!fileResponse.ok)throw new Error('APK download returned HTTP '+fileResponse.status);
      const bytes=Buffer.from(await fileResponse.arrayBuffer());
      res.setHeader('Content-Type','application/vnd.android.package-archive');
      res.setHeader('Content-Disposition','attachment; filename="AJ TV.apk"');
      res.setHeader('Content-Length',String(bytes.length));
      res.status(200).send(bytes);
      return;
    }
    res.status(200).json({tag_name:release.tag_name,name:release.name||release.tag_name,assets:[{name:apk.name,size:apk.size}]});
  }catch(error){
    console.error('AJ TV update proxy:',error);
    res.status(503).json({error:'AJ TV update service is temporarily unavailable.'});
  }
}
