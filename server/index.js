import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes,createHash,scryptSync,timingSafeEqual} from 'node:crypto';
import {openDb} from './db.js';
import {pathToFileURL} from 'node:url';
const assets=new Map(Object.entries({'/':['index.html','text/html'],'/admin':['admin.html','text/html'],'/privacy':['privacy.html','text/html'],'/style.css':['style.css','text/css'],'/app.js':['app.js','text/javascript'],'/admin.js':['admin.js','text/javascript'],'/logo.webp':['logo.webp','image/webp']}));
for(const [key,[file,type]] of assets) assets.set(key,[readFileSync(new URL('../public/'+file,import.meta.url)),type]);
const digest=s=>createHash('sha256').update(s).digest('hex');
const statusList=['new','contacted','booked','closed'];
const plans=['saas','basic','standard','audit','unsure'];
const error=(status,message)=>Object.assign(new Error(message),{status});
async function body(req){
 if(req.headers['content-type']?.split(';')[0]!=='application/json') throw error(415,'JSON required.');
 let size=0; const chunks=[]; for await(const chunk of req){size+=chunk.length;if(size>8192)throw error(413,'Request too large.');chunks.push(chunk);}
 try{const x=JSON.parse(Buffer.concat(chunks)); if(!x||typeof x!=='object'||Array.isArray(x))throw Error();return x;}catch{throw error(400,'Invalid JSON.');}
}
const clean=(s,max)=>typeof s==='string'&&s.trim().length<=max?s.trim():'';
function phoneNumber(s){s=clean(s,40).replace(/[\s()-]/g,'');if(/^03\d{9}$/.test(s))s='+92'+s.slice(1);if(/^923\d{9}$/.test(s))s='+'+s;return /^\+923\d{9}$/.test(s)?s:'';}
export function createApp({dbPath=':memory:',origin='http://127.0.0.1:3000',user='admin',passwordHash,secure=false}={}){
 if(!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(passwordHash||''))throw Error('Run npm run setup first; valid admin hash required.');
 if(secure&&!origin.startsWith('https://'))throw Error('Secure mode requires HTTPS origin.');
 const [salt,hash]=passwordHash.split(':');const db=openDb(dbPath);const rates=new Map();
 function limit(req,key,max,window=600000){const now=Date.now();for(const [k,v] of rates)if(v.until<=now)rates.delete(k);const k=key+':'+req.socket.remoteAddress;let v=rates.get(k);if(!v){if(rates.size>=10000)throw error(503,'Try again later.');rates.set(k,v={n:0,until:now+window});}if(++v.n>max)throw error(429,'Too many requests. Try again later.');}
 const cookie=(value,age)=>`cb_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure?'; Secure':''}`;
 function token(req){return /(?:^|;\s*)cb_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];}
 function authorized(req){const t=token(req);return t&&db.prepare('SELECT 1 FROM sessions WHERE token_hash=? AND expires>?').get(digest(t),Date.now());}
 const server=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  if(secure)res.setHeader('Strict-Transport-Security','max-age=31536000');
  const send=(code,value)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
  try{
   const path=new URL(req.url,origin).pathname;const method=req.method;
   if(method==='GET'&&assets.has(path)){const [data,type]=assets.get(path);res.writeHead(200,{'Content-Type':type,'Cache-Control':path==='/logo.webp'?'public, max-age=86400':'no-cache'});return res.end(data);}
   if(['POST','PATCH'].includes(method)&&req.headers.origin!==origin)throw error(403,'Origin rejected.');
   if(method==='GET'&&path==='/api/health')return send(200,{ok:true});
   if(method==='POST'&&path==='/api/demo'){
    limit(req,'demo',12);const x=await body(req);const name=clean(x.name,100),phone=phoneNumber(x.phone),business=clean(x.business,120),plan=x.plan;
    if(name.length<2||!phone||business.length<2||!plans.includes(plan)||x.consent!==true||x.website)throw error(400,'Check your details and consent.');
    const previous=db.prepare("SELECT 1 FROM demo_requests WHERE phone=? AND created_at>=datetime('now','-1 day')").get(phone);
    if(previous)return send(200,{message:'Thank you. Your request has been received for review.'});
    const ref=randomBytes(12).toString('hex');db.prepare('INSERT INTO demo_requests(reference,name,phone,business,plan,consent_at) VALUES(?,?,?,?,?,?)').run(ref,name,phone,business,plan,new Date().toISOString());
    return send(201,{message:'Thank you. Your request has been received for review.'});
   }
   if(method==='POST'&&path==='/api/admin/login'){
    limit(req,'login',8);const x=await body(req);const p=clean(x.password,256);const actual=scryptSync(p,salt,64);const match=timingSafeEqual(actual,Buffer.from(hash,'hex'));
    if(x.username!==user||!match)throw error(401,'Invalid credentials.');
    const old=token(req);if(old)db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(old));db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());const t=randomBytes(32).toString('hex');db.prepare('INSERT INTO sessions VALUES(?,?)').run(digest(t),Date.now()+8*3600000);res.setHeader('Set-Cookie',cookie(t,28800));return send(200,{ok:true});
   }
   if(path.startsWith('/api/admin/')){
    if(!authorized(req))throw error(401,'Sign in required.');
    if(method==='POST'&&path==='/api/admin/logout'){db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(token(req)));res.setHeader('Set-Cookie',cookie('',0));return send(200,{ok:true});}
    if(method==='GET'&&path==='/api/admin/leads'){const url=new URL(req.url,origin);const page=Math.min(100000,Math.max(1,parseInt(url.searchParams.get('page'),10)||1));return send(200,{leads:db.prepare('SELECT id,name,phone,business,plan,status,created_at FROM demo_requests ORDER BY id DESC LIMIT 50 OFFSET ?').all((page-1)*50),total:db.prepare('SELECT count(*) AS n FROM demo_requests').get().n});}
    const match=/^\/api\/admin\/leads\/(\d+)$/.exec(path);
    if(method==='PATCH'&&match){const x=await body(req);if(!statusList.includes(x.status))throw error(400,'Invalid status.');const id=Number(match[1]);const row=db.prepare('SELECT status FROM demo_requests WHERE id=?').get(id);if(!row)throw error(404,'Not found.');if(row.status!==x.status){db.exec('BEGIN');try{db.prepare('UPDATE demo_requests SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(x.status,id);db.prepare('INSERT INTO audit_log(lead_id,old_status,new_status) VALUES(?,?,?)').run(id,row.status,x.status);db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}}return send(200,{ok:true});}
   }
   throw error(404,'Not found.');
  }catch(e){if(!res.headersSent)send(e.status||500,{error:e.status?e.message:'Server error.'});else res.end();if(!e.status)console.error('Internal request error:',e.code||e.name);}
 });server.requestTimeout=15000;server.headersTimeout=10000;server.on('close',()=>db.close());return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const host=process.env.HOST||'127.0.0.1';const port=Number(process.env.PORT||3000);const secure=process.env.SECURE_COOKIES==='true';if(!secure&&!['127.0.0.1','localhost','::1'].includes(host))throw Error('Non-loopback binding requires secure cookies and HTTPS proxy.');const server=createApp({dbPath:process.env.DB_PATH||'./data/criticbill.sqlite',origin:process.env.PUBLIC_ORIGIN||`http://127.0.0.1:${port}`,user:process.env.ADMIN_USER||'admin',passwordHash:process.env.ADMIN_PASSWORD_HASH,secure});server.listen(port,host,()=>console.log(`CriticBill running at http://${host}:${port}`));}
