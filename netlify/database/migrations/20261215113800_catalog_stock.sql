ALTER TABLE ops_catalog_products
  ADD COLUMN stock_qty integer NOT NULL DEFAULT 0 CHECK (stock_qty BETWEEN 0 AND 1000000),
  ADD COLUMN stock_revision integer NOT NULL DEFAULT 1 CHECK (stock_revision > 0),
  ADD COLUMN shipping_fee integer CHECK (shipping_fee BETWEEN 0 AND 1000000000);
