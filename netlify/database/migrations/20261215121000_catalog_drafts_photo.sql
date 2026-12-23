ALTER TABLE ops_catalog_products
  ALTER COLUMN price DROP NOT NULL,
  ADD CONSTRAINT ops_catalog_publish_price CHECK (status <> 'published' OR price IS NOT NULL);

CREATE TABLE ops_catalog_photos (
  product_id uuid PRIMARY KEY REFERENCES ops_catalog_products(id) ON DELETE CASCADE,
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 4 AND 393216)
);
