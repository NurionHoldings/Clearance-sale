CREATE TABLE trade_accounts (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('general', 'retail')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'suspended')),
  business_name text NOT NULL DEFAULT '',
  business_number text NOT NULL DEFAULT '',
  vendor_code text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (role = 'general' AND business_name = '' AND business_number = '')
    OR (role = 'retail' AND char_length(business_name) BETWEEN 1 AND 80 AND business_number ~ '^[0-9]{10}$')
  )
);

CREATE TABLE trade_sessions (
  token text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES trade_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE INDEX trade_sessions_account ON trade_sessions(account_id);

ALTER TABLE catalog_orders ADD COLUMN buyer_role text NOT NULL DEFAULT 'guest'
  CHECK (buyer_role IN ('guest', 'general', 'retail'));
ALTER TABLE catalog_orders ADD COLUMN price_kind text NOT NULL DEFAULT 'general'
  CHECK (price_kind IN ('general', 'wholesale'));
ALTER TABLE catalog_orders ADD COLUMN buyer_account_id uuid REFERENCES trade_accounts(id);
