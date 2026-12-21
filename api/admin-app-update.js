import catalogHandler from './catalog.js';

// Keep the dedicated endpoint compatible with the shared catalogue updater.
// The Vercel rewrite normally sends this request to catalog.js directly.
export default async function handler(req,res){
  const url=new URL(req.url||'/api/admin-app-update','https://aj-tv.local');
  url.searchParams.set('type','admin-app-update');
  req.url=url.pathname+url.search;
  return catalogHandler(req,res);
}
