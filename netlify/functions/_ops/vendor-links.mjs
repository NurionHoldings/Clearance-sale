import {OpsError,id,uuid,integer} from './domain.mjs';
import {vendorByCode} from '../../../js/trade-vendors.mjs';

function vendorCode(value) {
  if(typeof value !== 'string' || vendorByCode(value)?.trade !== 'wholesale')
    throw new OpsError('등록된 도매 입점 코드인지 확인하세요.',400);
  return value;
}
const identifier=value=>{if(typeof value!=='string')throw new OpsError('잘못된 식별자입니다.');return uuid(value);};
const current = 'm.verified AND m.revision=l.merchant_revision AND m.owner_id=l.merchant_owner_id';
const view = row => ({linkId:row.id,vendorCode:row.vendor_code,merchantId:row.merchant_id,
  merchantRevision:row.merchant_revision,current:Boolean(row.current)});

export async function resolveVendor(pool, value) {
  const code = vendorCode(value);
  const {rows:[row]} = await pool.query(`SELECT l.merchant_id FROM ops_vendor_merchant_links l
    JOIN ops_merchants m ON m.id=l.merchant_id WHERE l.vendor_code=$1 AND ${current}`,[code]);
  if(!row) throw new OpsError('연결된 공개 업체 판매 페이지가 없습니다.',404);
  return {sellerId:row.merchant_id};
}

export function vendorLinkOperations({pool,tx,login,admin,merchant,audit}) {
  return {
    async listVendorLinks(a) {
      login(a);admin(a);
      const {rows}=await pool.query(`SELECT l.*, (${current}) AS current FROM ops_vendor_merchant_links l
        JOIN ops_merchants m ON m.id=l.merchant_id ORDER BY l.vendor_code`);
      return {links:rows.map(view)};
    },
    async bindVendorLink(a,v) {
      login(a);admin(a);
      const code=vendorCode(v?.vendorCode), mid=identifier(v?.merchantId);
      const rev=integer(v?.merchantRevision,1,2147483647,'업체 검증 버전');
      if(v?.checked!==true) throw new OpsError('업체와 도매 입점 코드의 실제 대응을 확인하세요.');
      return tx(async c=>{
        const m=await merchant(c,a,mid);
        if(!m.verified || m.revision!==rev) throw new OpsError('업체의 현재 검증 상태를 다시 확인하세요.',409);
        const {rows}=await c.query('SELECT * FROM ops_vendor_merchant_links WHERE vendor_code=$1 OR merchant_id=$2',[code,m.id]);
        if(rows.length){
          if(rows.length===1 && rows[0].vendor_code===code && rows[0].merchant_id===m.id &&
              rows[0].merchant_owner_id===m.owner_id && rows[0].merchant_revision===rev)
            return view({...rows[0],current:true});
          throw new OpsError('기존 연결(만료된 연결 포함)을 먼저 철회하세요.',409);
        }
        const key=id();
        const {rows:[row]}=await c.query(`INSERT INTO ops_vendor_merchant_links
          (id,vendor_code,merchant_id,merchant_owner_id,merchant_revision) VALUES($1,$2,$3,$4,$5) RETURNING *`,
          [key,code,m.id,m.owner_id,rev]);
        await audit(c,a,'vendor.linked',m.id,{linkId:key,vendorCode:code,merchantRevision:rev});
        return view({...row,current:true});
      });
    },
    async revokeVendorLink(a,v) {
      login(a);admin(a);
      const code=vendorCode(v?.vendorCode), key=identifier(v?.linkId);
      if(v?.checked!==true) throw new OpsError('도매 입점 코드 연결 철회를 확인하세요.');
      return tx(async c=>{
        const {rows:[row]}=await c.query('SELECT * FROM ops_vendor_merchant_links WHERE vendor_code=$1',[code]);
        if(!row) return {ok:true};
        if(row.id!==key.toLowerCase()) throw new OpsError('연결이 변경되었습니다. 새로고침해 주세요.',409);
        await c.query('DELETE FROM ops_vendor_merchant_links WHERE id=$1',[row.id]);
        await audit(c,a,'vendor.revoked',row.merchant_id,{linkId:row.id,vendorCode:code,merchantRevision:row.merchant_revision});
        return {ok:true};
      });
    }
  };
}
