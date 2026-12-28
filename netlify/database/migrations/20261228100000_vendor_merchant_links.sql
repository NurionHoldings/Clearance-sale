-- Explicit operator-confirmed link from a legacy wholesale QR code to a verified merchant.
-- No automatic data backfill; no legacy demo identifier is an Identity credential.
CREATE TABLE ops_vendor_merchant_links (
  id uuid PRIMARY KEY,
  vendor_code text NOT NULL UNIQUE CHECK(vendor_code IN ('fashion','outdoor','shoes','accessories','jewelry','farm','industry','appliances')),
  merchant_id uuid NOT NULL UNIQUE REFERENCES ops_merchants(id),
  merchant_owner_id text NOT NULL,
  merchant_revision integer NOT NULL CHECK(merchant_revision > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
