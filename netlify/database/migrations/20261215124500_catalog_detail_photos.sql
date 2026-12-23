CREATE TABLE ops_catalog_detail_photos (
  id uuid PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES ops_catalog_products(id) ON DELETE CASCADE,
  upload_order bigint GENERATED ALWAYS AS IDENTITY,
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 4 AND 393216)
);

CREATE INDEX ops_catalog_detail_photos_order ON ops_catalog_detail_photos(product_id, upload_order);
