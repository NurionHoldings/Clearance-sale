import {randomBytes} from 'node:crypto';
import {OpsError,id,text,uuid,integer} from '../_ops/domain.mjs';
import {phone} from '../_amart/domain.mjs';
import {listings,availableQty,liveListings} from '../../../js/catalog.mjs';
import {orderTerms,publicListing} from '../../../js/trade-pricing.mjs';
import {HOLD_INTERVAL_SQL,expireCatalogHolds} from '../_ops/hold.mjs';

export function createCommerce(pool){
 const q=(c,s,p=[])=>c.query(s,p), one=async(c,s,p=[])=>(await q(c,s,p)).rows[0];
 const login=a=>{if(!a?.id||!a.verified)throw new OpsError('이메일 인증을 마친 계정으로 로그인하세요.',401);};
 async function tx(fn){const c=await pool.connect();try{await q(c,'BEGIN');await q(c,'SELECT id FROM commerce_write_lock WHERE id=1 FOR UPDATE');const result=await fn(c);await q(c,'COMMIT');return result;}catch(e){await q(c,'ROLLBACK');throw e;}finally{c.release();}}
 async function ensureStock(c=pool){
  for(const p of liveListings()){
   await q(c,'INSERT INTO catalog_stock(listing_id,qty_on_hand,qty_reserved) VALUES($1,$2,$3) ON CONFLICT (listing_id) DO NOTHING',[p.id,p.qtyOnHand,p.qtyReserved]);
  }
 }
 async function stockOf(listingId,c=pool){
  await ensureStock(c);
  const row=await one(c,'SELECT * FROM catalog_stock WHERE listing_id=$1',[listingId]);
  const listing=liveListings().find(x=>x.id===listingId);
  if(!listing||!row)throw new OpsError('상품을 찾을 수 없습니다.',404);
  return {listing,row,available:Math.max(0,row.qty_on_hand-row.qty_reserved)};
 }
 async function catalog(viewer=null){
  await tx(async c=>{await expireCatalogHolds(c);});
  await ensureStock();
  const rows=(await q(pool,'SELECT * FROM catalog_stock')).rows;
  const map=Object.fromEntries(rows.map(r=>[r.listing_id,r]));
  return {paymentConnected:false,deliveryPartnerConnected:false,priceKind:viewer?.priceKind||'general',viewer:viewer||{role:'guest',status:'guest',priceKind:'general'},products:liveListings().map(p=>{const s=map[p.id];const live={...p,qtyOnHand:s?.qty_on_hand??p.qtyOnHand,qtyReserved:s?.qty_reserved??p.qtyReserved,available:s?Math.max(0,s.qty_on_hand-s.qty_reserved):availableQty(p)};return publicListing(live,viewer);})};
 }
 async function placeOrder(v,viewer=null){
  if(v.consent!==true)throw new OpsError('배송을 위한 수령 정보 이용에 동의하세요.');
  const listingId=text(v.listingId,'상품',80);
  const recipient=text(v.recipientName,'받는 분',40), tel=phone(v.phone), address=text(v.address,'배송 주소',300);
  return tx(async c=>{
   await expireCatalogHolds(c);
   const {listing,available}=await stockOf(listingId,c);
   const terms=orderTerms(listing,viewer,Number(v.qty));
   if(terms.error)throw new OpsError(terms.error);
   const qty=terms.qty;
   if(available<qty)throw new OpsError('판매 가능 수량이 부족합니다.',409);
   await q(c,'UPDATE catalog_stock SET qty_reserved=qty_reserved+$2 WHERE listing_id=$1',[listing.id,qty]);
   const goods=terms.price*qty, oid=id(), token=randomBytes(16).toString('hex');
   const buyerRole=viewer?.role==='retail'||viewer?.role==='general'?viewer.role:'guest';
   await q(c,`INSERT INTO catalog_orders(id,lookup_token,listing_id,title,seller_of_record,channel,qty,unit_price,goods_won,delivery_fee_won,quote_won,recipient_name,phone,address,status,buyer_role,price_kind,buyer_account_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$9,$10,$11,$12,'awaiting_payment',$13,$14,$15,${HOLD_INTERVAL_SQL})`,[oid,token,listing.id,listing.title,listing.sellerOfRecord,listing.channel,qty,terms.price,goods,recipient,tel,address,buyerRole,terms.priceKind,viewer?.id||null]);
   await q(c,'INSERT INTO catalog_deliveries(id,order_id,status) VALUES($1,$2,\'awaiting_partner\')',[id(),oid]);
   return orderView(c,oid,token);
  });
 }
 async function orderView(c,oid,token){
  const o=await one(c,'SELECT * FROM catalog_orders WHERE id=$1',[uuid(oid)]);
  if(!o||(token&&o.lookup_token!==token))throw new OpsError('주문을 찾을 수 없습니다.',404);
  const d=await one(c,'SELECT status,partner_name FROM catalog_deliveries WHERE order_id=$1',[o.id]);
  return {id:o.id,lookupToken:token||undefined,listingId:o.listing_id,title:o.title,sellerOfRecord:o.seller_of_record,channel:o.channel,qty:o.qty,unitPrice:o.unit_price,goodsWon:o.goods_won,deliveryFeeWon:o.delivery_fee_won,quoteWon:o.quote_won,recipientName:o.recipient_name,phone:o.phone,address:o.address,status:o.status,paymentState:o.payment_state,paymentConnected:false,paymentStep:'pre_payment',buyerRole:o.buyer_role,priceKind:o.price_kind,delivery:d,createdAt:o.created_at,expiresAt:o.expires_at};
 }
 async function getOrder(orderId,token){
  await tx(async c=>{await expireCatalogHolds(c);});
  return orderView(pool,orderId,text(token,'조회 확인값',64));
 }
 async function releaseCatalogOrder(c,o){
  await q(c,'UPDATE catalog_stock SET qty_reserved=GREATEST(0,qty_reserved-$2) WHERE listing_id=$1',[o.listing_id,o.qty]);
  await q(c,'UPDATE catalog_orders SET status=\'cancelled\' WHERE id=$1',[o.id]);
  await q(c,'UPDATE catalog_deliveries SET status=\'cancelled\' WHERE order_id=$1',[o.id]);
 }
 async function cancelOrder(orderId,token){
  return tx(async c=>{
   await expireCatalogHolds(c);
   const o=await one(c,'SELECT * FROM catalog_orders WHERE id=$1',[uuid(orderId)]);
   if(!o||o.lookup_token!==text(token,'조회 확인값',64))throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('취소할 수 없는 주문입니다.',409);
   await releaseCatalogOrder(c,o);
   return orderView(c,o.id,token);
  });
 }
 async function adminCancelOrder(a,orderId){
  login(a);if(!a.admin)throw new OpsError('관리자만 주문을 취소할 수 있습니다.',403);
  return tx(async c=>{
   await expireCatalogHolds(c);
   const o=await one(c,'SELECT * FROM catalog_orders WHERE id=$1',[uuid(orderId)]);
   if(!o)throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('취소할 수 없는 주문입니다.',409);
   await releaseCatalogOrder(c,o);
   return orderView(c,o.id);
  });
 }
 async function assignDelivery(a,orderId,v){
  login(a);if(!a.admin)throw new OpsError('관리자만 배송업체를 연결할 수 있습니다.',403);
  return tx(async c=>{
   await expireCatalogHolds(c);
   const o=await one(c,'SELECT * FROM catalog_orders WHERE id=$1',[uuid(orderId)]);
   if(!o)throw new OpsError('주문을 찾을 수 없습니다.',404);
   if(o.status!=='awaiting_payment')throw new OpsError('배송을 연결할 수 없는 주문입니다.',409);
   const partner=text(v.partnerName,'배송업체명',80), fee=integer(Number(v.deliveryFeeWon??0),0,100000,'배송비');
   await q(c,'UPDATE catalog_deliveries SET status=\'assigned\',partner_name=$2 WHERE order_id=$1',[o.id,partner]);
   await q(c,'UPDATE catalog_orders SET delivery_fee_won=$2,quote_won=goods_won+$2 WHERE id=$1',[o.id,fee]);
   return orderView(c,o.id);
  });
 }
 async function account(a){
  login(a);if(!a.admin)throw new OpsError('관리자 권한이 필요합니다.',403);
  await tx(async c=>{await expireCatalogHolds(c);});
  const orders=(await q(pool,'SELECT o.*, d.status AS delivery_status, d.partner_name FROM catalog_orders o JOIN catalog_deliveries d ON d.order_id=o.id ORDER BY o.created_at DESC LIMIT 200')).rows;
  return {orders,paymentConnected:false,holdMinutes:30};
 }
 return {catalog,placeOrder,getOrder,cancelOrder,adminCancelOrder,assignDelivery,account,ensureStock};
}
