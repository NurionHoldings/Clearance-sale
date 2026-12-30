import {randomBytes} from 'node:crypto';
import {OpsError,id,text,uuid,integer} from '../_ops/domain.mjs';
import {phone} from '../_amart/domain.mjs';
import {markets,assessReadiness,photoCaption} from '../../../js/specialty-market.mjs';
import {HOLD_INTERVAL_SQL,expireSpecialtyHolds} from '../_ops/hold.mjs';

const PHOTO_KEYS=new Set(['knit','fashion','shoes','bag','watch','jewelry','appliances','furniture','kitchen','sports','food','shirt','coat','tools']);

export function createSpecialty(pool){
 const q=(c,s,p=[])=>c.query(s,p), one=async(c,s,p=[])=>(await q(c,s,p)).rows[0];
 const login=a=>{if(!a?.id||!a.verified)throw new OpsError('이메일 인증을 마친 계정으로 로그인하세요.',401);};
 const admin=a=>{if(!a?.admin)throw new OpsError('관리자 권한이 필요합니다.',403);};
 async function tx(fn){const c=await pool.connect();try{await q(c,'BEGIN');await q(c,'SELECT id FROM specialty_write_lock WHERE id=1 FOR UPDATE');const result=await fn(c);await q(c,'COMMIT');return result;}catch(e){await q(c,'ROLLBACK');throw e;}finally{c.release();}}
 const asItem=row=>({
  market:row.market,category:row.category,state:row.state,grade:row.grade,price:row.price,
  quantity:row.qty_on_hand-row.qty_reserved,supplyApproved:row.supply_approved,saleRights:row.sale_rights,
  inspectionApproved:row.inspection_approved,actualPhoto:row.actual_photo,disclosureApproved:row.disclosure_approved,
  riskFlag:row.risk_flag,authenticity:row.authenticity,humanApproval:row.human_approval
 });
 const publicProduct=row=>({
  id:row.id,market:row.market,title:row.title,category:row.category,state:row.state,grade:row.grade,
  price:row.price,available:Math.max(0,row.qty_on_hand-row.qty_reserved),sellerOfRecord:row.seller_of_record,
  photoKey:row.photo_key,photoCaption:photoCaption({actualPhoto:row.actual_photo}),defects:row.defects,
  actualPhoto:row.actual_photo===true
 });
 function productInput(v){
  const market=text(v.market,'전문관',20);
  if(!markets[market])throw new OpsError('중고명품관 또는 반품마켓을 선택하세요.');
  const category=text(v.category,'분류',40), state=text(v.state,'상태',40);
  if(!Object.hasOwn(markets[market].categories,category)||category==='all')throw new OpsError('상품 분류를 확인하세요.');
  if(!Object.hasOwn(markets[market].states,state)||state==='all')throw new OpsError('상품 상태를 확인하세요.');
  const photoKey=text(v.photoKey,'사진 키',40);
  if(!PHOTO_KEYS.has(photoKey))throw new OpsError('출처가 기록된 사진만 연결할 수 있습니다.');
  const grade=market==='returns'?text(v.grade||state,'등급',8):null;
  if(market==='returns'&&grade!==state)throw new OpsError('반품 등급과 상태를 같게 입력하세요.');
  return {
   market,title:text(v.title,'상품명',80),category,state,grade,
   price:integer(Number(v.price),1,100000000,'판매가'),
   qtyOnHand:integer(Number(v.qtyOnHand),0,market==='luxury'?1:10000,'재고'),
   sellerOfRecord:text(v.sellerOfRecord,'판매자',80),photoKey,
   defects:typeof v.defects==='string'?v.defects.trim().slice(0,500):'',
   authenticity:market==='luxury'?text(v.authenticity||'unverified','감정 상태',20):null,
   supplyApproved:v.supplyApproved===true,saleRights:v.saleRights===true,
   inspectionApproved:v.inspectionApproved===true,actualPhoto:v.actualPhoto===true,
   disclosureApproved:v.disclosureApproved===true,riskFlag:v.riskFlag!==false,
   humanApproval:v.humanApproval===true,active:v.active===true
  };
 }
 async function catalog(market){
  if(!markets[market])throw new OpsError('전문관을 확인하세요.');
  await tx(async c=>{await expireSpecialtyHolds(c);});
  const rows=(await q(pool,'SELECT * FROM specialty_products WHERE market=$1 AND active=true ORDER BY title',[market])).rows
   .filter(row=>assessReadiness(market,asItem(row)).ready);
  return {market,title:markets[market].title,paymentConnected:false,deliveryPartnerConnected:false,products:rows.map(publicProduct)};
 }
 const soldProduct=row=>({
  ...publicProduct(row),available:0,sold:true,soldAt:row.sold_at||row.created_at
 });
 async function completed(market){
  if(market!=='luxury')throw new OpsError('중고명품관 거래완료만 조회할 수 있습니다.');
  const rows=(await q(pool,`SELECT p.*, o.created_at AS sold_at FROM specialty_orders o
    JOIN specialty_products p ON p.id=o.product_id
    WHERE o.market='luxury' AND o.status='completed' AND o.payment_state='paid'
    ORDER BY o.created_at DESC`)).rows;
  return {market,title:'거래완료',paymentConnected:false,products:rows.map(soldProduct)};
 }
 async function completedProduct(productId){
  const row=await one(pool,`SELECT p.*, o.created_at AS sold_at FROM specialty_orders o
    JOIN specialty_products p ON p.id=o.product_id
    WHERE p.id=$1 AND o.market='luxury' AND o.status='completed' AND o.payment_state='paid'
    ORDER BY o.created_at DESC LIMIT 1`,[uuid(productId)]);
  if(!row)throw new OpsError('거래완료 상품을 찾을 수 없습니다.',404);
  return soldProduct(row);
 }
 async function product(productId){
  await tx(async c=>{await expireSpecialtyHolds(c);});
  const row=await one(pool,'SELECT * FROM specialty_products WHERE id=$1 AND active=true',[uuid(productId)]);
  if(!row||!assessReadiness(row.market,asItem(row)).ready)throw new OpsError('상품을 찾을 수 없습니다.',404);
  return publicProduct(row);
 }
 async function placeOrder(v){
  if(v.consent!==true)throw new OpsError('배송을 위한 수령 정보 이용에 동의하세요.');
  const productId=uuid(v.productId), qty=integer(Number(v.qty||1),1,20,'수량');
  const recipient=text(v.recipientName,'받는 분',40), tel=phone(v.phone), address=text(v.address,'배송 주소',300);
  return tx(async c=>{
   await expireSpecialtyHolds(c);
   const row=await one(c,'SELECT * FROM specialty_products WHERE id=$1 AND active=true',[productId]);
   if(!row||!assessReadiness(row.market,asItem(row)).ready)throw new OpsError('판매 승인 상품을 다시 확인하세요.',409);
   if(row.market==='luxury'&&qty!==1)throw new OpsError('중고명품관 상품은 단품으로만 접수합니다.');
   if(row.qty_on_hand-row.qty_reserved<qty)throw new OpsError('판매 가능 수량이 부족합니다.',409);
   await q(c,'UPDATE specialty_products SET qty_reserved=qty_reserved+$2 WHERE id=$1',[row.id,qty]);
   const goods=row.price*qty, oid=id(), token=randomBytes(16).toString('hex');
   await q(c,`INSERT INTO specialty_orders(id,lookup_token,product_id,market,title,seller_of_record,qty,unit_price,goods_won,delivery_fee_won,quote_won,recipient_name,phone,address,status,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$9,$10,$11,$12,'awaiting_payment',${HOLD_INTERVAL_SQL})`,[oid,token,row.id,row.market,row.title,row.seller_of_record,qty,row.price,goods,recipient,tel,address]);
   await q(c,'INSERT INTO specialty_deliveries(id,order_id,status) VALUES($1,$2,\'awaiting_partner\')',[id(),oid]);
   return orderView(c,oid,token);
  });
 }
 async function orderView(c,oid,token){
  const o=await one(c,'SELECT * FROM specialty_orders WHERE id=$1',[uuid(oid)]);
  if(!o||(token&&o.lookup_token!==token))throw new OpsError('주문을 찾을 수 없습니다.',404);
  const d=await one(c,'SELECT status,partner_name FROM specialty_deliveries WHERE order_id=$1',[o.id]);
  return {id:o.id,lookupToken:token||undefined,productId:o.product_id,market:o.market,title:o.title,sellerOfRecord:o.seller_of_record,qty:o.qty,unitPrice:o.unit_price,goodsWon:o.goods_won,deliveryFeeWon:o.delivery_fee_won,quoteWon:o.quote_won,recipientName:o.recipient_name,phone:o.phone,address:o.address,status:o.status,paymentState:o.payment_state,paymentConnected:false,paymentStep:'pre_payment',delivery:d,createdAt:o.created_at,expiresAt:o.expires_at};
 }
 async function getOrder(orderId,token){
  await tx(async c=>{await expireSpecialtyHolds(c);});
  return orderView(pool,orderId,text(token,'조회 확인값',64));
 }
 async function releaseSpecialtyOrder(c,o){
  await q(c,'UPDATE specialty_products SET qty_reserved=GREATEST(0,qty_reserved-$2) WHERE id=$1',[o.product_id,o.qty]);
  await q(c,'UPDATE specialty_orders SET status=\'cancelled\' WHERE id=$1',[o.id]);
  await q(c,'UPDATE specialty_deliveries SET status=\'cancelled\' WHERE order_id=$1',[o.id]);
 }
 async function cancelOrder(orderId,token){
  return tx(async c=>{
   await expireSpecialtyHolds(c);
   const o=await one(c,'SELECT * FROM specialty_orders WHERE id=$1',[uuid(orderId)]);
   if(!o||o.lookup_token!==text(token,'조회 확인값',64))throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('취소할 수 없는 주문입니다.',409);
   await releaseSpecialtyOrder(c,o);
   return orderView(c,o.id,token);
  });
 }
 async function adminCancelOrder(a,orderId){
  login(a);admin(a);
  return tx(async c=>{
   await expireSpecialtyHolds(c);
   const o=await one(c,'SELECT * FROM specialty_orders WHERE id=$1',[uuid(orderId)]);
   if(!o)throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('취소할 수 없는 주문입니다.',409);
   await releaseSpecialtyOrder(c,o);
   return orderView(c,o.id);
  });
 }
 async function assignDelivery(a,orderId,v){
  login(a);admin(a);
  return tx(async c=>{
   await expireSpecialtyHolds(c);
   const o=await one(c,'SELECT * FROM specialty_orders WHERE id=$1',[uuid(orderId)]);
   if(!o)throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('배송을 연결할 수 없는 주문입니다.',409);
   const partner=text(v.partnerName,'배송업체명',80), fee=integer(Number(v.deliveryFeeWon??0),0,100000,'배송비');
   await q(c,'UPDATE specialty_deliveries SET status=\'assigned\',partner_name=$2 WHERE order_id=$1',[o.id,partner]);
   await q(c,'UPDATE specialty_orders SET delivery_fee_won=$2,quote_won=goods_won+$2 WHERE id=$1',[o.id,fee]);
   return orderView(c,o.id);
  });
 }
 async function saveProduct(a,v){
  login(a);admin(a);
  const p=productInput(v);
  const ready=assessReadiness(p.market,{...p,quantity:p.qtyOnHand});
  if(p.active&&!ready.ready)throw new OpsError('판매 공개 전에 '+ready.reasons.join(', ')+'이 필요합니다.');
  if(v.id){
   const existing=await one(pool,'SELECT * FROM specialty_products WHERE id=$1',[uuid(v.id)]);
   if(!existing)throw new OpsError('상품을 찾을 수 없습니다.',404);
   if(p.qtyOnHand<existing.qty_reserved)throw new OpsError('예약 수량보다 재고를 줄일 수 없습니다.',409);
   await q(pool,`UPDATE specialty_products SET market=$2,title=$3,category=$4,state=$5,grade=$6,price=$7,qty_on_hand=$8,seller_of_record=$9,photo_key=$10,defects=$11,authenticity=$12,supply_approved=$13,sale_rights=$14,inspection_approved=$15,actual_photo=$16,disclosure_approved=$17,risk_flag=$18,human_approval=$19,active=$20 WHERE id=$1`,
    [existing.id,p.market,p.title,p.category,p.state,p.grade,p.price,p.qtyOnHand,p.sellerOfRecord,p.photoKey,p.defects,p.authenticity,p.supplyApproved,p.saleRights,p.inspectionApproved,p.actualPhoto,p.disclosureApproved,p.riskFlag,p.humanApproval,p.active]);
   return {id:existing.id,...p,ready:ready.ready};
  }
  const pid=id();
  await q(pool,`INSERT INTO specialty_products(id,market,title,category,state,grade,price,qty_on_hand,seller_of_record,photo_key,defects,authenticity,supply_approved,sale_rights,inspection_approved,actual_photo,disclosure_approved,risk_flag,human_approval,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
   [pid,p.market,p.title,p.category,p.state,p.grade,p.price,p.qtyOnHand,p.sellerOfRecord,p.photoKey,p.defects,p.authenticity,p.supplyApproved,p.saleRights,p.inspectionApproved,p.actualPhoto,p.disclosureApproved,p.riskFlag,p.humanApproval,p.active]);
  return {id:pid,...p,ready:ready.ready};
 }
 async function account(a){
  login(a);admin(a);
  await tx(async c=>{await expireSpecialtyHolds(c);});
  const products=(await q(pool,'SELECT * FROM specialty_products ORDER BY created_at DESC LIMIT 200')).rows;
  const orders=(await q(pool,'SELECT o.*, d.status AS delivery_status, d.partner_name FROM specialty_orders o JOIN specialty_deliveries d ON d.order_id=o.id ORDER BY o.created_at DESC LIMIT 200')).rows;
  return {products,orders,paymentConnected:false,holdMinutes:30};
 }
 return {catalog,product,completed,completedProduct,placeOrder,getOrder,cancelOrder,adminCancelOrder,assignDelivery,saveProduct,account};
}
