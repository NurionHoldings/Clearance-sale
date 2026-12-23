CREATE TABLE ops_catalog_products (
 id uuid PRIMARY KEY,
 merchant_id uuid NOT NULL REFERENCES ops_merchants(id),
 title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
 description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 600),
 major text NOT NULL,
 middle text NOT NULL,
 minor text NOT NULL,
 price integer NOT NULL CHECK (price BETWEEN 1 AND 1000000000),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','hidden')),
 revision integer NOT NULL DEFAULT 1,
 published_merchant_revision integer,
 CHECK ((status = 'published') = (published_merchant_revision IS NOT NULL))
);
CREATE INDEX ops_catalog_products_merchant ON ops_catalog_products(merchant_id);
