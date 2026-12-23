CREATE TABLE IF NOT EXISTS specialty_write_lock (id integer PRIMARY KEY CHECK(id=1));
INSERT INTO specialty_write_lock VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS specialty_products (
 id uuid PRIMARY KEY,
 market text NOT NULL CHECK(market IN ('luxury','returns')),
 title text NOT NULL,
 category text NOT NULL,
 state text NOT NULL,
 grade text,
 price integer NOT NULL CHECK(price>0),
 qty_on_hand integer NOT NULL CHECK(qty_on_hand>=0),
 qty_reserved integer NOT NULL DEFAULT 0 CHECK(qty_reserved>=0),
 seller_of_record text NOT NULL,
 photo_key text NOT NULL,
 defects text NOT NULL DEFAULT '',
 authenticity text,
 supply_approved boolean NOT NULL DEFAULT false,
 sale_rights boolean NOT NULL DEFAULT false,
 inspection_approved boolean NOT NULL DEFAULT false,
 actual_photo boolean NOT NULL DEFAULT false,
 disclosure_approved boolean NOT NULL DEFAULT false,
 risk_flag boolean NOT NULL DEFAULT true,
 human_approval boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(qty_reserved<=qty_on_hand)
);
CREATE TABLE IF NOT EXISTS specialty_orders (
 id uuid PRIMARY KEY,
 lookup_token text NOT NULL UNIQUE,
 product_id uuid NOT NULL REFERENCES specialty_products(id),
 market text NOT NULL CHECK(market IN ('luxury','returns')),
 title text NOT NULL,
 seller_of_record text NOT NULL,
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
CREATE TABLE IF NOT EXISTS specialty_deliveries (
 id uuid PRIMARY KEY,
 order_id uuid NOT NULL UNIQUE REFERENCES specialty_orders(id),
 status text NOT NULL CHECK(status IN ('awaiting_partner','assigned','cancelled')),
 partner_name text,
 created_at timestamptz NOT NULL DEFAULT now()
);
