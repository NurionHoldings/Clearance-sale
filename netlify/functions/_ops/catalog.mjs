import {resolveVendor} from './vendor-links.mjs';
import { MAX_PRODUCTS_PER_VENDOR } from '../../../js/capacity.mjs';
import { MAX_CATALOG_PHOTO_BASE64, MAX_DETAIL_PHOTOS } from '../../../js/catalog-photos.mjs';
import { categorySelection } from '../../../js/taxonomy.mjs';
import { OpsError, id, integer, text, uuid, hash } from './domain.mjs';
import { representativeJPEG } from './representative-jpeg.mjs';

const publicFields = row => ({
  id: row.id, sellerId: row.merchant_id, sellerOfRecord: row.seller_name,
  title: row.title, description: row.description, price: row.price,
  categoryPath: [row.major, row.middle, row.minor],
  stockQty: row.stock_qty, shippingFee: row.shipping_fee, hasPhoto: row.has_photo === true,
  detailPhotoIds: row.detail_photo_ids, photoVersion: row.revision
});
const catalogPage = (rows, map) => ({ products: rows.slice(0,250).map(map), next: rows.length>250?rows[249].id:null });
const catalogJoin = `FROM ops_catalog_products p JOIN ops_merchants m ON m.id=p.merchant_id
  WHERE p.status='published' AND p.price IS NOT NULL AND m.verified AND p.published_merchant_revision=m.revision`;
const stockFields = row => ({ id: row.id, stockQty: row.stock_qty, price: row.price, shippingFee: row.shipping_fee });
const hasPhoto = 'EXISTS (SELECT 1 FROM ops_catalog_photos i WHERE i.product_id=p.id) AS has_photo';
const detailPhotos = `ARRAY(SELECT i.id FROM ops_catalog_detail_photos i WHERE i.product_id=p.id
  ORDER BY i.upload_order) AS detail_photo_ids`;
const jpeg = (value) => {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string' || value.length > MAX_CATALOG_PHOTO_BASE64 || value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new OpsError('상품 사진은 384KB 이하 JPEG 파일이어야 합니다.');
  }
  const data = Buffer.from(value, 'base64');
  if (!data.subarray(0,3).equals(Buffer.from([0xff,0xd8,0xff])) || !data.subarray(-2).equals(Buffer.from([0xff,0xd9]))) {
    throw new OpsError('JPEG 이미지 형식을 확인하세요.');
  }
  return data;
};
async function savePhoto(c, productId, photo) {
  if (photo === undefined) return;
  if (photo === null) await c.query('DELETE FROM ops_catalog_photos WHERE product_id=$1', [productId]);
  else await c.query(`INSERT INTO ops_catalog_photos(product_id,data) VALUES($1,$2)
    ON CONFLICT(product_id) DO UPDATE SET data=excluded.data`, [productId, photo]);
}
function detailPhotoChanges(value, adding = false) {
  if (value === undefined) return null;
  if (!value || !Array.isArray(value.add) || !Array.isArray(value.remove) ||
      value.add.length > MAX_DETAIL_PHOTOS || value.remove.length > MAX_DETAIL_PHOTOS ||
      (adding && value.remove.length) ||
      value.add.some(photo => typeof photo !== 'string') || value.remove.some(key => typeof key !== 'string')) {
    throw new OpsError(`상세 사진은 상품당 최대 ${MAX_DETAIL_PHOTOS}장까지 등록할 수 있습니다.`);
  }
  const remove = new Set(value.remove.map(photoId => uuid(photoId).toLowerCase()));
  return { add: value.add.map(jpeg), remove };
}
async function saveDetailPhotos(c, productId, changes) {
  if (!changes || (!changes.add.length && !changes.remove.size)) return;
  const { rows } = await c.query('SELECT id FROM ops_catalog_detail_photos WHERE product_id=$1', [productId]);
  const ids = new Set(rows.map(photo => photo.id));
  if ([...changes.remove].some(photoId => !ids.has(photoId))) {
    throw new OpsError('이 상품에 등록된 상세 사진만 삭제할 수 있습니다.', 409);
  }
  if (ids.size - changes.remove.size + changes.add.length > MAX_DETAIL_PHOTOS) {
    throw new OpsError(`상세 사진은 상품당 최대 ${MAX_DETAIL_PHOTOS}장까지 등록할 수 있습니다.`);
  }
  if (changes.remove.size) await c.query('DELETE FROM ops_catalog_detail_photos WHERE product_id=$1 AND id=ANY($2::uuid[])',
    [productId, [...changes.remove]]);
  for (const data of changes.add) {
    await c.query('INSERT INTO ops_catalog_detail_photos(id,product_id,data) VALUES($1,$2,$3)', [id(), productId, data]);
  }
}
export const catalogPhotoResponse = (data, headers) => new Response(new Uint8Array(data), {
  headers: { ...headers, 'Content-Type': 'image/jpeg', 'Cross-Origin-Resource-Policy': 'same-origin' }
});

async function quote(pool, request, origin) {
  if (request.headers.get('origin') !== origin || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new OpsError('같은 사이트에서 요청하세요.', 403);
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new OpsError('JSON 요청이 필요합니다.', 415);
  if (Number(request.headers.get('content-length')) > 2048) throw new OpsError('요청이 너무 큽니다.', 413);
  const raw = await request.text();
  if (raw.length > 2048) throw new OpsError('요청이 너무 큽니다.', 413);
  let input;
  try { input = JSON.parse(raw); } catch { throw new OpsError('JSON 형식 오류입니다.'); }
  if (!input || Object.keys(input).sort().join(',') !== 'expectedPrice,expectedShippingFee,productId,quantity') {
    throw new OpsError('상품·수량·확인한 가격과 배송비만 보내주세요.');
  }
  const productId = uuid(input.productId);
  const quantity = integer(input.quantity, 1, 1_000_000, '주문 수량');
  const price = integer(input.expectedPrice, 1, 1_000_000_000, '확인한 가격');
  const shipping = integer(input.expectedShippingFee, 0, 1_000_000_000, '확인한 배송비');
  const { rows: [item] } = await pool.query(`SELECT p.id,p.merchant_id,m.data->>'name' AS seller_name,
    p.title,p.price,p.shipping_fee,p.stock_qty ${catalogJoin} AND p.id=$1`, [productId]);
  if (!item) throw new OpsError('현재 공개된 상품이 아닙니다.', 404);
  if (item.stock_qty < quantity) throw new OpsError('판매 가능 재고가 변경되었습니다. 수량을 다시 확인해 주세요.', 409);
  if (item.shipping_fee === null) throw new OpsError('배송비가 아직 설정되지 않았습니다.', 409);
  if (item.price !== price || item.shipping_fee !== shipping) throw new OpsError('상품 가격 또는 배송비가 변경되었습니다. 새 금액을 확인해 주세요.', 409);
  const subtotal = item.price * quantity;
  return {
    status: 'before-payment', productId, sellerId: item.merchant_id, sellerOfRecord: item.seller_name, title: item.title,
    quantity, unitPrice: item.price, subtotal, shippingFee: item.shipping_fee, total: subtotal + item.shipping_fee,
    availableStock: item.stock_qty, checkedAt: new Date().toISOString(), inventoryReserved: false, charged: false
  };
}

export function publicCatalogHTTP(pool) {
  return async request => {
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    try {
      const url = new URL(request.url);
      if (url.pathname === '/catalog-api/quote') {
        if (request.method !== 'POST') throw new OpsError('지원하지 않는 요청입니다.', 405);
        return Response.json(await quote(pool(), request, url.origin), { headers });
      }
      if (request.method !== 'GET') throw new OpsError('지원하지 않는 요청입니다.', 405);
      if (url.pathname.startsWith('/catalog-api/vendor/')) {
        return Response.json(await resolveVendor(pool(),url.pathname.slice('/catalog-api/vendor/'.length)),{headers});
      }
      if (url.pathname.startsWith('/catalog-api/photo/')) {
        const path = url.pathname.slice('/catalog-api/photo/'.length).split('/');
        if (path.length > 2) throw new OpsError('공개된 상품 사진이 없습니다.', 404);
        const key = uuid(path[0]), detailId = path.length === 2 ? uuid(path[1]) : null;
        const { rows: [photo] } = await pool().query(detailId
          ? `SELECT (SELECT data FROM ops_catalog_detail_photos WHERE product_id=p.id AND id=$2) AS data ${catalogJoin} AND p.id=$1`
          : `SELECT (SELECT data FROM ops_catalog_photos WHERE product_id=p.id) AS data ${catalogJoin} AND p.id=$1`,
        detailId ? [key, detailId] : [key]);
        if (!photo?.data) throw new OpsError('공개된 상품 사진이 없습니다.', 404);
        return catalogPhotoResponse(photo.data, headers);
      }
      const sellerQuery = url.searchParams.get('sellerId');
      const sellerId = sellerQuery === null ? null : uuid(sellerQuery);
      const stock = url.searchParams.get('stock');
      if (stock !== null) {
        const ids = [...new Set(stock.split(','))];
        if (ids.length > 50) throw new OpsError('한 번에 50개 상품의 재고를 조회할 수 있습니다.');
        const { rows } = await pool().query(`SELECT p.id,p.price,p.stock_qty,p.shipping_fee
          ${catalogJoin} AND p.id=ANY($1::uuid[]) AND ($2::uuid IS NULL OR p.merchant_id=$2)`, [ids.map(uuid), sellerId]);
        return Response.json({ products: rows.map(stockFields) }, { headers });
      }
      const after = url.searchParams.get('after');
      const { rows } = await pool().query(`
        SELECT p.id, p.merchant_id, m.data->>'name' AS seller_name,
               p.title, p.description, p.major, p.middle, p.minor, p.price, p.stock_qty, p.shipping_fee, p.revision, ${hasPhoto}, ${detailPhotos}
        ${catalogJoin}
          AND ($1::uuid IS NULL OR p.id>$1::uuid)
          AND ($2::uuid IS NULL OR p.merchant_id=$2)
        ORDER BY p.id LIMIT 251
      `, [after === null ? null : uuid(after), sellerId]);
      return Response.json(catalogPage(rows,publicFields), { headers });
    } catch (error) {
      return Response.json({ error: error instanceof OpsError?error.message:'공개 전시를 불러올 수 없습니다.' },
        { status: error instanceof OpsError?error.status:503, headers });
    }
  };
}

export function catalogOperations({ pool, editDesignerPage, login, admin, merchant, audit }) {
  async function product(c, actor, key) {
    const row = (await c.query('SELECT * FROM ops_catalog_products WHERE id=$1', [uuid(key)])).rows[0];
    if (!row) throw new OpsError('전시 상품을 찾을 수 없습니다.', 404);
    return { row, owner: await merchant(c, actor, row.merchant_id) };
  }
  function fields(v) {
    const { major, middle, minor } = categorySelection(new URLSearchParams({
      major: v?.major, middle: v?.middle, minor: v?.minor
    }));
    if (!minor) throw new OpsError('상품 대·중·소분류를 정확히 선택하세요.');
    return [text(v.title, '상품명', 80), text(v.description, '상품 설명', 600), major, middle, minor,
      v.price == null ? null : integer(v.price, 1, 1_000_000_000, '전시 가격')];
  }
  function revision(row, v) {
    if (row.revision !== v?.revision) throw new OpsError('상품이 변경되었습니다. 목록을 다시 불러오세요.', 409);
  }
  return {
    async listCatalog(actor, after = null) {
      login(actor);
      const { rows } = await pool.query(`
        SELECT p.*, m.data->>'name' AS seller_name, m.verified, m.revision AS merchant_revision, ${hasPhoto}, ${detailPhotos},
          (m.verified AND p.published_merchant_revision=m.revision) IS TRUE AS visible
        FROM ops_catalog_products p JOIN ops_merchants m ON m.id=p.merchant_id
        WHERE ($1::uuid IS NULL OR p.id>$1::uuid) ${actor.admin ? '' : 'AND m.owner_id=$2'}
        ORDER BY p.id LIMIT 251
      `, [after===null?null:uuid(after), ...(actor.admin?[]:[actor.id])]);
      return catalogPage(rows,row => ({ ...publicFields(row), status: row.status, revision: row.revision,
        stockRevision: row.stock_revision, merchantRevision: row.merchant_revision, verified: row.verified, visible: row.visible }));
    },
    async catalogPhoto(actor, key, detailId = null) {
      login(actor);
      const { row } = await product(pool, actor, key);
      const { rows: [photo] } = await pool.query(detailId === null
        ? 'SELECT data FROM ops_catalog_photos WHERE product_id=$1'
        : 'SELECT data FROM ops_catalog_detail_photos WHERE product_id=$1 AND id=$2',
      detailId === null ? [row.id] : [row.id, uuid(detailId)]);
      if (!photo?.data) throw new OpsError('등록된 상품 사진이 없습니다.', 404);
      return photo.data;
    },
    async createCatalogProduct(actor, v) {
      login(actor);
      if (actor.admin) throw new OpsError('업체 계정으로 상품을 등록하세요.', 403);
      const input = fields(v), photo = jpeg(v.photo), details = detailPhotoChanges(v.detailPhotos, true);
      return editDesignerPage(actor, v?.editCode, async c => {
        const owner = (await c.query('SELECT id FROM ops_merchants WHERE owner_id=$1', [actor.id])).rows[0];
        if (!owner) throw new OpsError('먼저 업체 정보를 등록하세요.', 409);
        const { count } = (await c.query('SELECT count(*) AS count FROM ops_catalog_products WHERE merchant_id=$1', [owner.id])).rows[0];
        if (Number(count) >= MAX_PRODUCTS_PER_VENDOR) throw new OpsError('업체별 상품 등록 한도 50개에 도달했습니다.', 409);
        const key = id();
        await c.query(`INSERT INTO ops_catalog_products(id,merchant_id,title,description,major,middle,minor,price)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [key, owner.id, ...input]);
        await savePhoto(c, key, photo);
        await saveDetailPhotos(c, key, details);
        await audit(c, actor, 'catalog.draft_created', key, { merchantId: owner.id });
        return { id: key };
      });
    },
    async updateCatalogProduct(actor, key, action, v) {
      login(actor);
      if (action === 'publish') admin(actor);
      else if (actor.admin && action !== 'hide') throw new OpsError('업체 계정으로 초안을 관리하세요.', 403);
      return editDesignerPage(actor, v?.editCode, async c => {
        const { row, owner } = await product(c, actor, key);
        revision(row, v);
        if (action === 'publish') {
          if (!owner.verified || owner.revision !== v.merchantRevision) throw new OpsError('업체 정보를 검증하고 최신 상품 목록을 다시 불러오세요.', 409);
          if (row.price === null) throw new OpsError('가격을 입력한 뒤 공개할 수 있습니다.', 409);
          await c.query(`UPDATE ops_catalog_products SET status='published', published_merchant_revision=$2,
            revision=revision+1 WHERE id=$1`, [row.id, owner.revision]);
        } else if (action === 'hide') {
          await c.query(`UPDATE ops_catalog_products SET status='hidden', published_merchant_revision=NULL,
            revision=revision+1 WHERE id=$1`, [row.id]);
        } else if (action === 'delete') {
          if (row.status === 'published') throw new OpsError('관리자가 전시를 내린 다음 삭제하세요.', 409);
          await c.query('DELETE FROM ops_catalog_products WHERE id=$1', [row.id]);
        } else if (action === 'edit') {
          const details = detailPhotoChanges(v.detailPhotos);
          await c.query(`UPDATE ops_catalog_products SET title=$2,description=$3,major=$4,middle=$5,minor=$6,price=$7,
            status='draft', published_merchant_revision=NULL, revision=revision+1 WHERE id=$1`, [row.id, ...fields(v)]);
          await savePhoto(c, row.id, jpeg(v.photo));
          await saveDetailPhotos(c, row.id, details);
        } else throw new OpsError('지원하지 않는 상품 처리입니다.', 404);
        await audit(c, actor, `catalog.${action}`, row.id, { merchantId: owner.id, previousRevision: row.revision });
        return { ok: true };
      });
    },
    async replaceCatalogPhoto(actor, key, v) {
      login(actor);
      // This is a merchant-only operation even for dual-role/admin accounts.
      if (actor.admin) throw new OpsError('본인 업체 계정으로 사진을 변경하세요.', 403);
      if (!v || typeof v !== 'object' || Array.isArray(v) ||
          Object.keys(v).some(k => !['photo','revision','merchantRevision','rightsConfirmed','editCode'].includes(k)) ||
          v.rightsConfirmed !== true) throw new OpsError('본인 상품의 사진 사용권 확인이 필요합니다.', 400);
      const checkedProduct = async c => {
        const { row, owner } = await product(c, actor, key);
        if (owner.owner_id !== actor.id) throw new OpsError('본인 업체 상품만 변경할 수 있습니다.', 403);
        revision(row, v);
        if (!owner.verified || row.status !== 'published' || row.price === null ||
            row.published_merchant_revision !== owner.revision || v.merchantRevision !== owner.revision) {
          throw new OpsError('현재 승인·공개 상태와 최신 업체 정보가 필요합니다.', 409);
        }
        return { row, owner };
      };
      // Bound expensive image processing outside the shared operations write lock.
      // The preflight is only an optimization, never an authorization decision.
      await checkedProduct(pool);
      const photo = representativeJPEG(v.photo);
      return editDesignerPage(actor, v.editCode, async c => {
        const { row, owner } = await checkedProduct(c);
        const { rows: [previous] } = await c.query('SELECT data FROM ops_catalog_photos WHERE product_id=$1', [row.id]);
        const beforeHash = previous?.data ? hash(Buffer.from(previous.data)) : null, afterHash = hash(photo);
        await savePhoto(c, row.id, photo);
        const { rows: [updated] } = await c.query(
          'UPDATE ops_catalog_products SET revision=revision+1 WHERE id=$1 RETURNING revision', [row.id]);
        // The existing audit table persists action/entity/actor/digest, not the
        // payload; retain explicit SHA/revisions in the new action, never bytes or edit code.
        await audit(c, actor,
          `catalog.photo_replaced:sha256:${beforeHash ?? 'none'}:${afterHash}:rev:${row.revision}:${updated.revision}:merchant:${owner.revision}:rights:confirmed`,
          row.id, { merchantId: owner.id, previousHash: beforeHash, photoHash: afterHash,
            previousRevision: row.revision, revision: updated.revision, merchantRevision: owner.revision, rightsConfirmed: true });
        return { id: row.id, hasPhoto: true, revision: updated.revision, photoVersion: updated.revision };
      });
    },
    async updateCatalogStock(actor, key, v) {
      login(actor);
      const qty = integer(v?.stockQty, 0, 1_000_000, '판매 가능 재고');
      const fee = v?.shippingFee === null ? null : integer(v?.shippingFee, 0, 1_000_000_000, '상품 배송비');
      return editDesignerPage(actor, v?.editCode, async c => {
        const { row } = await product(c, actor, key);
        if (row.stock_revision !== v?.stockRevision) throw new OpsError('다른 화면에서 재고 또는 배송비를 수정했습니다. 목록을 다시 불러오세요.', 409);
        if (row.stock_qty === qty && row.shipping_fee === fee) return { stockRevision: row.stock_revision };
        await c.query(`UPDATE ops_catalog_products SET stock_qty=$2, shipping_fee=$3,
          stock_revision=stock_revision+1 WHERE id=$1`, [row.id, qty, fee]);
        await audit(c, actor, 'catalog.stock_updated', row.id, { stockBefore: row.stock_qty, stockAfter: qty,
          shippingBefore: row.shipping_fee, shippingAfter: fee });
        return { stockRevision: row.stock_revision + 1 };
      });
    }
  };
}
