CREATE TABLE amart_write_lock (id integer PRIMARY KEY CHECK(id=1));
INSERT INTO amart_write_lock VALUES(1);
CREATE TABLE amart_stores (
 id uuid PRIMARY KEY,
 merchant_id uuid NOT NULL REFERENCES ops_merchants(id),
 store_type text NOT NULL CHECK(store_type IN ('convenience','banchan','small_mart')),
 name text NOT NULL,
 address text NOT NULL,
 lat double precision NOT NULL CHECK(lat>=33 AND lat<=39),
 lng double precision NOT NULL CHECK(lng>=124 AND lng<=132),
 radius_m integer NOT NULL CHECK(radius_m BETWEEN 300 AND 8000),
 active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE amart_products (
 id uuid PRIMARY KEY,
 store_id uuid NOT NULL REFERENCES amart_stores(id),
 title text NOT NULL,
 unit text NOT NULL,
 middle text NOT NULL,
 minor text NOT NULL,
 price integer NOT NULL CHECK(price>0),
 qty_on_hand integer NOT NULL CHECK(qty_on_hand>=0),
 qty_reserved integer NOT NULL DEFAULT 0 CHECK(qty_reserved>=0),
 storage text NOT NULL CHECK(storage IN ('ambient','chilled','frozen')),
 origin text NOT NULL,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(qty_reserved<=qty_on_hand)
);
CREATE TABLE amart_orders (
 id uuid PRIMARY KEY,
 store_id uuid NOT NULL REFERENCES amart_stores(id),
 lookup_token text NOT NULL UNIQUE,
 recipient_name text NOT NULL,
 phone text NOT NULL,
 address text NOT NULL,
 goods_won integer NOT NULL CHECK(goods_won>0),
 status text NOT NULL CHECK(status IN ('awaiting_payment','cancelled')),
 payment_state text NOT NULL DEFAULT 'not_started' CHECK(payment_state='not_started'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE amart_order_lines (
 order_id uuid NOT NULL REFERENCES amart_orders(id),
 product_id uuid NOT NULL REFERENCES amart_products(id),
 title text NOT NULL,
 unit text NOT NULL,
 unit_price integer NOT NULL CHECK(unit_price>0),
 qty integer NOT NULL CHECK(qty>0),
 PRIMARY KEY(order_id, product_id)
);
CREATE TABLE amart_deliveries (
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES amart_orders(id),
 status text NOT NULL CHECK(status IN ('awaiting_partner','cancelled')),
 partner_name text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX amart_stores_active_idx ON amart_stores(active);
CREATE INDEX amart_products_store_idx ON amart_products(store_id, active);
