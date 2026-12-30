import {randomBytes} from 'node:crypto';
import {OpsError,id,text,uuid,integer} from '../_ops/domain.mjs';
import {STORE_TYPES,DISTRICTS,coord,distanceM,phone,storeInput,productInput} from './domain.mjs';
import {MAX_PRODUCTS_PER_VENDOR} from '../../../js/capacity.mjs';
import {HOLD_INTERVAL_SQL,expireAmartHolds} from '../_ops/hold.mjs';

export function createAmart(pool,{clock=()=>new Date()}={}){
 const q=(c,s,p=[])=>c.query(s,p), one=async(c,s,p=[])=>(await q(c,s,p)).rows[0];
 const login=a=>{if(!a?.id||!a.verified)throw new OpsError('이메일 인증을 마친 계정으로 로그인하세요.',401);};
 const admin=a=>{if(!a?.admin)throw new OpsError('관리자 권한이 필요합니다.',403);};
 async function tx(fn){const c=await pool.connect();try{await q(c,'BEGIN');await q(c,'SELECT id FROM amart_write_lock WHERE id=1 FOR UPDATE');const result=await fn(c);await q(c,'COMMIT');return result;}catch(e){await q(c,'ROLLBACK');if(e.code==='23505')throw new OpsError('이미 등록·처리된 자료입니다.',409);throw e;}finally{c.release();}}
 async function merchantFor(c,a){const m=await one(c,'SELECT * FROM ops_merchants WHERE owner_id=$1',[a.id]);if(!m)throw new OpsError('먼저 운영센터에서 업체 정보를 저장하세요.',409);if(!m.verified)throw new OpsError('관리자 업체 검증 후 매장을 등록할 수 있습니다.',409);return m;}
 async function storeOwned(c,a,sid){const s=await one(c,'SELECT s.*,m.owner_id,m.verified,m.data AS merchant FROM amart_stores s JOIN ops_merchants m ON m.id=s.merchant_id WHERE s.id=$1',[uuid(sid)]);if(!s)throw new OpsError('매장을 찾을 수 없습니다.',404);if(!a.admin&&s.owner_id!==a.id)throw new OpsError('본인 매장만 관리할 수 있습니다.',403);return s;}
 const publicStore=s=>({id:s.id,name:s.name,storeType:s.store_type,storeTypeLabel:STORE_TYPES[s.store_type],address:s.address,lat:Number(s.lat),lng:Number(s.lng),radiusM:s.radius_m,distanceM:s.distanceM??null,productCount:Number(s.product_count||0)});
 const publicProduct=p=>({id:p.id,storeId:p.store_id,title:p.title,unit:p.unit,middle:p.middle,minor:p.minor,price:p.price,stock:p.qty_on_hand-p.qty_reserved,storage:p.storage,origin:p.origin,sellerOfRecord:p.seller_name||p.store_name});

 async function readiness(){
  await tx(async c=>{await expireAmartHolds(c);});
  const stores=Number((await one(pool,'SELECT count(*) AS n FROM amart_stores WHERE active=true')).n);
  const products=Number((await one(pool,'SELECT count(*) AS n FROM amart_products p JOIN amart_stores s ON s.id=p.store_id WHERE s.active=true AND p.active=true')).n);
  return {stores,products,paymentConnected:false,deliveryPartnerConnected:false,blockers:[
   stores?null:'공개 가능한 입점마트가 없습니다.',
   products?null:'판매 가능한 입점마트 상품이 없습니다.',
   '결제대행사 연결 전입니다. 주문은 접수만 되고 결제완료로 처리하지 않습니다.',
   '배달업체 연결 전입니다. 주문 접수 후 배차는 대기 상태로 남습니다.'
  ].filter(Boolean)};
 }

 async function nearby({lat,lng,district}={}){
  await tx(async c=>{await expireAmartHolds(c);});
  let origin;
  if(lat!=null&&lng!=null)origin=coord(lat,lng);
  else if(district&&DISTRICTS[district])origin=DISTRICTS[district];
  else throw new OpsError('현재 위치 또는 장보기 지역이 필요합니다.');
  const rows=(await q(pool,`SELECT s.*, m.data->>'name' AS merchant_name,
    (SELECT count(*) FROM amart_products p WHERE p.store_id=s.id AND p.active=true AND p.qty_on_hand>p.qty_reserved) AS product_count
    FROM amart_stores s JOIN ops_merchants m ON m.id=s.merchant_id
    WHERE s.active=true AND m.verified=true`)).rows;
  return {origin,stores:rows.map(s=>({...s,distanceM:distanceM(origin,{lat:Number(s.lat),lng:Number(s.lng)})})).filter(s=>s.distanceM<=s.radius_m).sort((a,b)=>a.distanceM-b.distanceM||a.name.localeCompare(b.name,'ko')).map(publicStore)};
 }

 async function storeCatalog(storeId,{middle,minor,q:query}={}){
  await tx(async c=>{await expireAmartHolds(c);});
  const s=await one(pool,`SELECT s.*, m.data->>'name' AS seller_name FROM amart_stores s JOIN ops_merchants m ON m.id=s.merchant_id WHERE s.id=$1 AND s.active=true AND m.verified=true`,[uuid(storeId)]);
  if(!s)throw new OpsError('이용할 수 있는 매장이 없습니다.',404);
  const rows=(await q(pool,`SELECT p.*, $2 AS seller_name, $3 AS store_name FROM amart_products p WHERE p.store_id=$1 AND p.active=true ORDER BY p.title`,[s.id,s.seller_name,s.name])).rows
   .filter(p=>(!middle||p.middle===middle)&&(!minor||p.minor===minor)&&(!query||`${p.title} ${p.unit}`.includes(query)));
  return {store:publicStore({...s,product_count:rows.length}),products:rows.map(publicProduct)};
 }

 async function placeOrder(v){
  if(v.consent!==true)throw new OpsError('배달을 위한 수령 정보 이용에 동의하세요.');
  const storeId=uuid(v.storeId), lines=Array.isArray(v.lines)?v.lines:[];
  if(!lines.length||lines.length>50)throw new OpsError('주문 상품을 확인하세요.');
  const recipient=text(v.recipientName,'받는 분',40), tel=phone(v.phone), address=text(v.address,'배달 주소',300);
  return tx(async c=>{
   await expireAmartHolds(c);
   const s=await one(c,`SELECT s.* FROM amart_stores s JOIN ops_merchants m ON m.id=s.merchant_id WHERE s.id=$1 AND s.active=true AND m.verified=true`,[storeId]);
   if(!s)throw new OpsError('이용할 수 있는 매장이 없습니다.',404);
   const packed=[];
   for(const line of lines){
    const qty=integer(Number(line.qty),1,99,'수량');
    const p=await one(c,'SELECT * FROM amart_products WHERE id=$1 AND store_id=$2 AND active=true',[uuid(line.productId),s.id]);
    if(!p)throw new OpsError('매장 상품을 다시 확인하세요.',409);
    if(p.qty_on_hand-p.qty_reserved<qty)throw new OpsError(`${p.title} 재고가 부족합니다.`,409);
    packed.push({p,qty});
   }
   for(const {p,qty} of packed)await q(c,'UPDATE amart_products SET qty_reserved=qty_reserved+$2,updated_at=now() WHERE id=$1',[p.id,qty]);
   const goods=packed.reduce((n,{p,qty})=>n+p.price*qty,0);
   const oid=id(), token=randomBytes(16).toString('hex'), did=id();
   await q(c,`INSERT INTO amart_orders(id,store_id,lookup_token,recipient_name,phone,address,goods_won,delivery_fee_won,quote_won,status,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,0,$7,'awaiting_payment',${HOLD_INTERVAL_SQL})`,[oid,s.id,token,recipient,tel,address,goods]);
   for(const {p,qty} of packed)await q(c,'INSERT INTO amart_order_lines(order_id,product_id,title,unit,unit_price,qty) VALUES($1,$2,$3,$4,$5,$6)',[oid,p.id,p.title,p.unit,p.price,qty]);
   await q(c,'INSERT INTO amart_deliveries(id,order_id,status) VALUES($1,$2,\'awaiting_partner\')',[did,oid]);
   return orderView(c,oid,token);
  });
 }

 async function orderView(c,oid,token){
  const o=await one(c,'SELECT o.*, s.name AS store_name FROM amart_orders o JOIN amart_stores s ON s.id=o.store_id WHERE o.id=$1',[uuid(oid)]);
  if(!o||(token&&o.lookup_token!==token))throw new OpsError('주문을 찾을 수 없습니다.',404);
  const lines=(await q(c,'SELECT product_id,title,unit,unit_price,qty FROM amart_order_lines WHERE order_id=$1',[o.id])).rows;
  const d=await one(c,'SELECT status,partner_name FROM amart_deliveries WHERE order_id=$1',[o.id]);
  return {id:o.id,lookupToken:token||undefined,storeId:o.store_id,storeName:o.store_name,recipientName:o.recipient_name,phone:o.phone,address:o.address,goodsWon:o.goods_won,deliveryFeeWon:o.delivery_fee_won||0,quoteWon:o.quote_won||o.goods_won,status:o.status,paymentState:o.payment_state,paymentConnected:false,paymentStep:'pre_payment',delivery:d,lines,createdAt:o.created_at,expiresAt:o.expires_at};
 }

 async function getOrder(orderId,token){
  await tx(async c=>{await expireAmartHolds(c);});
  return orderView(pool,orderId,text(token,'조회 확인값',64));
 }

 async function releaseAmartOrder(c,o){
  const lines=(await q(c,'SELECT product_id,qty FROM amart_order_lines WHERE order_id=$1',[o.id])).rows;
  for(const line of lines)await q(c,'UPDATE amart_products SET qty_reserved=GREATEST(0,qty_reserved-$2),updated_at=now() WHERE id=$1',[line.product_id,line.qty]);
  await q(c,'UPDATE amart_orders SET status=\'cancelled\' WHERE id=$1',[o.id]);
  await q(c,'UPDATE amart_deliveries SET status=\'cancelled\' WHERE order_id=$1',[o.id]);
 }

 async function cancelOrder(orderId,token){
  return tx(async c=>{
   await expireAmartHolds(c);
   const o=await one(c,'SELECT * FROM amart_orders WHERE id=$1',[uuid(orderId)]);
   if(!o||o.lookup_token!==text(token,'조회 확인값',64))throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('취소할 수 없는 주문입니다.',409);
   await releaseAmartOrder(c,o);
   return orderView(c,o.id,token);
  });
 }

 async function adminCancelOrder(a,orderId){
  login(a);
  return tx(async c=>{
   await expireAmartHolds(c);
   const o=await one(c,'SELECT o.*, m.owner_id FROM amart_orders o JOIN amart_stores s ON s.id=o.store_id JOIN ops_merchants m ON m.id=s.merchant_id WHERE o.id=$1',[uuid(orderId)]);
   if(!o)throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(!a.admin&&o.owner_id!==a.id)throw new OpsError('본인 매장 주문만 취소할 수 있습니다.',403);
   if(o.status!=='awaiting_payment')throw new OpsError('취소할 수 없는 주문입니다.',409);
   await releaseAmartOrder(c,o);
   return orderView(c,o.id);
  });
 }

 async function saveStore(a,v){
  login(a);
  return tx(async c=>{
   const m=a.admin&&v.merchantId?await one(c,'SELECT * FROM ops_merchants WHERE id=$1',[uuid(v.merchantId)]):await merchantFor(c,a);
   if(!m?.verified)throw new OpsError('검증된 업체만 매장을 등록할 수 있습니다.',409);
   const data=storeInput(v);
   if(v.id){
    const old=await storeOwned(c,a,v.id);
    await q(c,'UPDATE amart_stores SET store_type=$2,name=$3,address=$4,lat=$5,lng=$6,radius_m=$7,active=false,updated_at=now() WHERE id=$1',[old.id,data.storeType,data.name,data.address,data.lat,data.lng,data.radiusM]);
    return one(c,'SELECT * FROM amart_stores WHERE id=$1',[old.id]);
   }
   const sid=id();
   await q(c,'INSERT INTO amart_stores(id,merchant_id,store_type,name,address,lat,lng,radius_m,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,false)',[sid,m.id,data.storeType,data.name,data.address,data.lat,data.lng,data.radiusM]);
   return one(c,'SELECT * FROM amart_stores WHERE id=$1',[sid]);
  });
 }

 async function setStoreActive(a,storeId,active){
  login(a);admin(a);
  return tx(async c=>{
   const s=await storeOwned(c,a,storeId);
   if(active&&!s.verified)throw new OpsError('검증된 업체 매장만 공개할 수 있습니다.',409);
   await q(c,'UPDATE amart_stores SET active=$2,updated_at=now() WHERE id=$1',[s.id,Boolean(active)]);
   return {ok:true,active:Boolean(active)};
  });
 }

 async function saveProduct(a,v){
  login(a);
  return tx(async c=>{
   const s=await storeOwned(c,a,v.storeId);
   const data=productInput(v);
   if(v.id){
    const p=await one(c,'SELECT * FROM amart_products WHERE id=$1 AND store_id=$2',[uuid(v.id),s.id]);
    if(!p)throw new OpsError('상품을 찾을 수 없습니다.',404);
    if(data.qtyOnHand<p.qty_reserved)throw new OpsError('예약 수량보다 재고를 줄일 수 없습니다.',409);
    await q(c,'UPDATE amart_products SET title=$2,unit=$3,middle=$4,minor=$5,price=$6,qty_on_hand=$7,storage=$8,origin=$9,updated_at=now() WHERE id=$1',[p.id,data.title,data.unit,data.middle,data.minor,data.price,data.qtyOnHand,data.storage,data.origin]);
    return one(c,'SELECT * FROM amart_products WHERE id=$1',[p.id]);
   }
   const n=Number((await one(c,'SELECT count(*) AS n FROM amart_products WHERE store_id=$1',[s.id])).n);
   if(n>=MAX_PRODUCTS_PER_VENDOR)throw new OpsError('업체별 상품은 최대 50종입니다.',409);
   const pid=id();
   await q(c,'INSERT INTO amart_products(id,store_id,title,unit,middle,minor,price,qty_on_hand,storage,origin) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[pid,s.id,data.title,data.unit,data.middle,data.minor,data.price,data.qtyOnHand,data.storage,data.origin]);
   return one(c,'SELECT * FROM amart_products WHERE id=$1',[pid]);
  });
 }

 async function account(a){
  login(a);
  await tx(async c=>{await expireAmartHolds(c);});
  const stores=(await q(pool,a.admin?'SELECT s.*, m.data->>\'name\' AS merchant_name FROM amart_stores s JOIN ops_merchants m ON m.id=s.merchant_id ORDER BY s.created_at':'SELECT s.*, m.data->>\'name\' AS merchant_name FROM amart_stores s JOIN ops_merchants m ON m.id=s.merchant_id WHERE m.owner_id=$1 ORDER BY s.created_at',a.admin?[]:[a.id])).rows;
  const ids=stores.map(s=>s.id);
  const products=ids.length?(await q(pool,'SELECT * FROM amart_products WHERE store_id=ANY($1::uuid[]) ORDER BY title',[ids])).rows:[];
  const orders=ids.length?(await q(pool,'SELECT o.id,o.store_id,o.recipient_name,o.phone,o.address,o.goods_won,o.delivery_fee_won,o.quote_won,o.status,o.payment_state,o.created_at,o.expires_at,d.status AS delivery_status,d.partner_name FROM amart_orders o JOIN amart_deliveries d ON d.order_id=o.id WHERE o.store_id=ANY($1::uuid[]) ORDER BY o.created_at DESC LIMIT 200',[ids])).rows:[];
  return {actor:a,stores,products,orders,paymentConnected:false,deliveryPartnerConnected:false,holdMinutes:30};
 }

 async function assignDelivery(a,orderId,v){
  login(a);
  return tx(async c=>{
   await expireAmartHolds(c);
   const o=await one(c,'SELECT o.*, s.merchant_id, m.owner_id FROM amart_orders o JOIN amart_stores s ON s.id=o.store_id JOIN ops_merchants m ON m.id=s.merchant_id WHERE o.id=$1',[uuid(orderId)]);
   if(!o)throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(!a.admin&&o.owner_id!==a.id)throw new OpsError('본인 매장 주문만 배송 연결할 수 있습니다.',403);
   if(o.status!=='awaiting_payment')throw new OpsError('배송을 연결할 수 없는 주문입니다.',409);
   const partner=text(v.partnerName,'배달업체명',80);
   const fee=integer(Number(v.deliveryFeeWon??0),0,100000,'배달비');
   await q(c,'UPDATE amart_deliveries SET status=\'assigned\',partner_name=$2 WHERE order_id=$1',[o.id,partner]);
   await q(c,'UPDATE amart_orders SET delivery_fee_won=$2,quote_won=goods_won+$2 WHERE id=$1',[o.id,fee]);
   return orderView(c,o.id);
  });
 }

 return {readiness,nearby,storeCatalog,placeOrder,getOrder,cancelOrder,adminCancelOrder,saveStore,setStoreActive,saveProduct,account,assignDelivery};
}
