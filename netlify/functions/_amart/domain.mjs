import {OpsError,text,integer,uuid} from '../_ops/domain.mjs';
export {OpsError,text,integer,uuid};
export const STORE_TYPES={convenience:'편의점',banchan:'반찬가게',small_mart:'일반 소형마트'};
export const DISTRICTS={
 '서울 강동구':{lat:37.5301,lng:127.1238},
 '대전 동구':{lat:36.3504,lng:127.4548}
};
export function coord(lat,lng){
 const a=Number(lat),b=Number(lng);
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<33||a>39||b<124||b>132)throw new OpsError('국내 좌표 범위를 확인하세요.');
 return {lat:a,lng:b};
}
export function distanceM(a,b){
 const r=6371000,toRad=x=>x*Math.PI/180;
 const dLat=toRad(b.lat-a.lat),dLng=toRad(b.lng-a.lng);
 const s=Math.sin(dLat/2)**2+Math.cos(toRad(a.lat))*Math.cos(toRad(b.lat))*Math.sin(dLng/2)**2;
 return Math.round(2*r*Math.asin(Math.min(1,Math.sqrt(s))));
}
export function phone(v){
 const n=String(v||'').replace(/\D/g,'');
 if(!/^01[016789]\d{7,8}$/.test(n))throw new OpsError('휴대전화 번호를 확인하세요.');
 return n;
}
export function storeInput(v){
 const storeType=text(v.storeType,'매장 유형',20);
 if(!STORE_TYPES[storeType])throw new OpsError('편의점·반찬가게·일반 소형마트 중에서 선택하세요.');
 const c=coord(v.lat,v.lng);
 return {storeType,name:text(v.name,'매장명',80),address:text(v.address,'매장 주소',300),lat:c.lat,lng:c.lng,radiusM:integer(Number(v.radiusM),300,8000,'배달 반경(m)')};
}
export function productInput(v){
 const storage=text(v.storage,'보관 방식',20);
 if(!['ambient','chilled','frozen'].includes(storage))throw new OpsError('보관 방식을 선택하세요.');
 return {title:text(v.title,'상품명',80),unit:text(v.unit,'구성·중량',40),middle:text(v.middle,'중분류',40),minor:text(v.minor,'소분류',40),price:integer(Number(v.price),1,10000000,'가격'),qtyOnHand:integer(Number(v.qtyOnHand),0,100000,'재고'),storage,origin:text(v.origin,'원산지',40)};
}
