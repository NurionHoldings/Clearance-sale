ALTER TABLE amart_orders ADD COLUMN IF NOT EXISTS delivery_fee_won integer NOT NULL DEFAULT 0 CHECK(delivery_fee_won>=0);
ALTER TABLE amart_orders ADD COLUMN IF NOT EXISTS quote_won integer;
UPDATE amart_orders SET quote_won=goods_won WHERE quote_won IS NULL;
ALTER TABLE amart_deliveries DROP CONSTRAINT IF EXISTS amart_deliveries_status_check;
ALTER TABLE amart_deliveries ADD CONSTRAINT amart_deliveries_status_check CHECK(status IN ('awaiting_partner','assigned','cancelled'));
CREATE TABLE IF NOT EXISTS commerce_write_lock (id integer PRIMARY KEY CHECK(id=1));
INSERT INTO commerce_write_lock VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS catalog_stock (
 listing_id text PRIMARY KEY,
 qty_on_hand integer NOT NULL CHECK(qty_on_hand>=0),
 qty_reserved integer NOT NULL DEFAULT 0 CHECK(qty_reserved>=0),
 CHECK(qty_reserved<=qty_on_hand)
);
CREATE TABLE IF NOT EXISTS catalog_orders (
 id uuid PRIMARY KEY,
 lookup_token text NOT NULL UNIQUE,
 listing_id text NOT NULL,
 title text NOT NULL,
 seller_of_record text NOT NULL,
 channel text NOT NULL,
 qty integer NOT NULL CHECK(qty>0),
 unit_price integer NOT NULL CHECK(unit_price>0),
 goods_won integer NOT NULL CHECK(goods_won>0),
 delivery_fee_won integer NOT NULL DEFAULT 0 CHECK(delivery_fee_won>=0),
 quote_won integer NOT NULL CHECK(quote_won>0),
 recipient_name text NOT NULL,
 phone text NOT NULL,
 address text NOT NULL,
 status text NOT NULL CHECK(status IN ('awaiting_payment','cancelled')),
 payment_state text NOT NULL DEFAULT 'not_started' CHECK(payment_state='not_started'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS catalog_deliveries (
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES catalog_orders(id),
 status text NOT NULL CHECK(status IN ('awaiting_partner','assigned','cancelled')),
 partner_name text,
 created_at timestamptz NOT NULL DEFAULT now()
);
