export const MAX_DETAIL_PHOTOS = 5;
export const MAX_CATALOG_PHOTO_BYTES = 384 * 1024;
export const MAX_CATALOG_PHOTO_BASE64 = 4 * Math.ceil(MAX_CATALOG_PHOTO_BYTES / 3);
export const MAX_CATALOG_EDIT_BODY = (1 + MAX_DETAIL_PHOTOS) * MAX_CATALOG_PHOTO_BASE64 + 24000;

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export const isCatalogId = value => typeof value === 'string' && uuid.test(value);
export const detailPhotoIds = item => Array.isArray(item?.detailPhotoIds)
  ? item.detailPhotoIds.filter(isCatalogId).slice(0, MAX_DETAIL_PHOTOS) : [];
