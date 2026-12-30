import {PGlite} from '@electric-sql/pglite';
import {createServer} from 'node:http';
import {createReadStream,existsSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {extname,join,normalize,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createAmart} from '../netlify/functions/_amart/service.mjs';
import {amartHTTP} from '../netlify/functions/_amart/http.mjs';
import {createCommerce} from '../netlify/functions/_commerce/service.mjs';
import {commerceHTTP} from '../netlify/functions/_commerce/http.mjs';
import {createSpecialty} from '../netlify/functions/_specialty/service.mjs';
import {specialtyHTTP} from '../netlify/functions/_specialty/http.mjs';
import {createAcademy} from '../netlify/functions/_academy/service.mjs';
import {academyHTTP} from '../netlify/functions/_academy/http.mjs';
import {createTrade} from '../netlify/functions/_trade/service.mjs';
import {tradeHTTP} from '../netlify/functions/_trade/http.mjs';
import {foodProducts} from '../js/arirang-data.mjs';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const port=Number(process.env.PREOPS_PORT||4180);
const host=process.env.PREOPS_HOST||'127.0.0.1';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2','.mp3':'audio/mpeg','.mp4':'video/mp4','.txt':'text/plain; charset=utf-8'};
const admin={id:'platform-owner',email:'admin@example.test',verified:true,admin:true};
const seller={id:'merchant-one',email:'seller@example.test',verified:true,admin:false};

const db=new PGlite();
for(const file of readdirSync(join(root,'netlify/database/migrations')).filter(f=>f.endsWith('.sql')).sort()){
 await db.exec(readFileSync(join(root,'netlify/database/migrations',file),'utf8'));
}
let tail=Promise.resolve();
const pool={query:(...a)=>db.query(...a),async connect(){const old=tail;let release;tail=new Promise(r=>release=r);await old;return {query:(...a)=>db.query(...a),release};}};
const merchantId='11111111-1111-4111-8111-111111111111';
await db.query('INSERT INTO ops_merchants(id,owner_id,data,verified,payout_reference) VALUES($1,$2,$3,true,$4)',[merchantId,seller.id,JSON.stringify({name:'강동 근거리마트',businessNumber:'1234567890',representative:'검증대표',contact:'02-0000-0000',address:'서울 강동구'}), 'LOCAL-SEED']);
const amart=createAmart(pool), commerce=createCommerce(pool), specialty=createSpecialty(pool), academy=createAcademy(pool), trade=createTrade(pool);
const near=await amart.saveStore(admin,{merchantId,storeType:'small_mart',name:'강동 근거리마트',address:'서울 강동구 천호동',lat:37.5385,lng:127.1237,radiusM:4000});
const far=await amart.saveStore(admin,{merchantId,storeType:'convenience',name:'강동 편의점',address:'서울 강동구 성내동',lat:37.5488,lng:127.1462,radiusM:2500});
await amart.setStoreActive(admin,near.id,true);
await amart.setStoreActive(admin,far.id,true);
for(const p of foodProducts){
 await amart.saveProduct(admin,{storeId:near.id,title:p.title,unit:p.unit,middle:p.categoryPath[1],minor:p.categoryPath[2],price:p.price,qtyOnHand:p.stock,storage:p.storage,origin:p.origin==='상품 등록 시 확인'?'국내산':p.origin});
}
await amart.saveProduct(admin,{storeId:far.id,title:'편의점 생수',unit:'500mL × 6병',middle:'drinks',minor:'water',price:3200,qtyOnHand:20,storage:'ambient',origin:'국내산'});
await commerce.ensureStock();
await specialty.saveProduct(admin,{market:'luxury',title:'검수 승인 가죽 가방',category:'bags',state:'good',price:890000,qtyOnHand:1,sellerOfRecord:'명품 입점 판매자',photoKey:'bag',defects:'사용 흔적 경미 · 연출 이미지',authenticity:'confirmed',supplyApproved:true,saleRights:true,inspectionApproved:true,disclosureApproved:true,riskFlag:false,humanApproval:true,actualPhoto:false,active:true});
await specialty.saveProduct(admin,{market:'returns',title:'단순 개봉 패션 상품',category:'fashion',state:'A',grade:'A',price:29000,qtyOnHand:4,sellerOfRecord:'반품 입점 판매자',photoKey:'fashion',defects:'택 제거 · 연출 이미지',supplyApproved:true,saleRights:true,inspectionApproved:true,disclosureApproved:true,riskFlag:false,humanApproval:false,actualPhoto:false,active:true});
await academy.saveCourse(admin,{title:'라이브 진행 기초',track:'host',summary:'상품 소개 순서와 라이브 진행 흐름을 실습합니다.',tuitionWon:120000,seats:12,photoKey:'fashion',active:true});
await academy.saveCourse(admin,{title:'스튜디오 실습',track:'studio',summary:'조명·카메라·송출 준비를 스튜디오에서 확인합니다.',tuitionWon:180000,seats:8,photoKey:'appliances',active:true});

const amartHandler=amartHTTP({service:()=>amart,getActor:async()=>admin});
const commerceHandler=commerceHTTP({service:()=>commerce,getActor:async()=>admin,getViewer:async(req)=>trade.session(req)});
const tradeHandler=tradeHTTP({service:()=>trade,getActor:async()=>admin});
const specialtyHandler=specialtyHTTP({service:()=>specialty,getActor:async()=>admin});
const academyHandler=academyHTTP({service:()=>academy,getActor:async()=>admin});

async function toRequest(req){
 const origin=`http://${host}:${port}`;
 const chunks=[];for await (const c of req)chunks.push(c);
 const body=['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks);
 return new Request(origin+req.url,{method:req.method,headers:req.headers,body});
}
function sendFile(res,file){
 const type=mime[extname(file)]||'application/octet-stream';
 res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});
 createReadStream(file).pipe(res);
}

const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,`http://${host}:${port}`);
  if(url.pathname.startsWith('/amart-api')){const out=await amartHandler(await toRequest(req));res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));return;}
  if(url.pathname.startsWith('/commerce-api')){const out=await commerceHandler(await toRequest(req));res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));return;}
  if(url.pathname.startsWith('/trade-api')){const out=await tradeHandler(await toRequest(req));res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));return;}
  if(url.pathname.startsWith('/specialty-api')){const out=await specialtyHandler(await toRequest(req));res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));return;}
  if(url.pathname.startsWith('/academy-api')){const out=await academyHandler(await toRequest(req));res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));return;}
  let rel=decodeURIComponent(url.pathname);
  if(rel==='/')rel='/index.html';
  if(rel.endsWith('/'))rel+='index.html';
  const file=normalize(join(root,rel));
  if(!file.startsWith(root)||!existsSync(file)||!statSync(file).isFile()){res.writeHead(404);res.end('not found');return;}
  sendFile(res,file);
 }catch(err){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:String(err.message||err)}));}
});
server.listen(port,host,()=>console.log(`preops server http://${host}:${port}`));
