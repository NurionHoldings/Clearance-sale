ALTER TABLE catalog_orders ADD COLUMN IF NOT EXISTS expires_at timestamptz;
UPDATE catalog_orders SET expires_at = created_at + interval '30 minutes' WHERE expires_at IS NULL;
ALTER TABLE catalog_orders ALTER COLUMN expires_at SET DEFAULT (now() + interval '30 minutes');
ALTER TABLE catalog_orders ALTER COLUMN expires_at SET NOT NULL;

ALTER TABLE amart_orders ADD COLUMN IF NOT EXISTS expires_at timestamptz;
UPDATE amart_orders SET expires_at = created_at + interval '30 minutes' WHERE expires_at IS NULL;
ALTER TABLE amart_orders ALTER COLUMN expires_at SET DEFAULT (now() + interval '30 minutes');
ALTER TABLE amart_orders ALTER COLUMN expires_at SET NOT NULL;

ALTER TABLE specialty_orders ADD COLUMN IF NOT EXISTS expires_at timestamptz;
UPDATE specialty_orders SET expires_at = created_at + interval '30 minutes' WHERE expires_at IS NULL;
ALTER TABLE specialty_orders ALTER COLUMN expires_at SET DEFAULT (now() + interval '30 minutes');
ALTER TABLE specialty_orders ALTER COLUMN expires_at SET NOT NULL;

ALTER TABLE academy_enrollments ADD COLUMN IF NOT EXISTS expires_at timestamptz;
UPDATE academy_enrollments SET expires_at = created_at + interval '30 minutes' WHERE expires_at IS NULL;
ALTER TABLE academy_enrollments ALTER COLUMN expires_at SET DEFAULT (now() + interval '30 minutes');
ALTER TABLE academy_enrollments ALTER COLUMN expires_at SET NOT NULL;

ALTER TABLE trade_accounts ALTER COLUMN status SET DEFAULT 'pending';
