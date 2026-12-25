-- A customer can ask a kitchen for a big order, like 20 plates for a party. The kitchen answers with
-- a price per plate, which becomes a private listing only that customer can order and pay for.
ALTER TYPE listing_status ADD VALUE IF NOT EXISTS 'BULK';

CREATE TYPE bulk_status AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'ORDERED');

CREATE TABLE bulk_requests (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id      UUID NOT NULL REFERENCES users (id),
  seller_id        UUID NOT NULL REFERENCES users (id),
  -- The dish they asked from, if they asked from one. The title is kept either way.
  listing_id       UUID REFERENCES listings (id) ON DELETE SET NULL,
  title            TEXT NOT NULL,
  quantity         INTEGER NOT NULL CHECK (quantity BETWEEN 5 AND 500),
  delivery_date    DATE NOT NULL,
  fulfilment       fulfilment NOT NULL,
  note             TEXT NOT NULL DEFAULT '',
  status           bulk_status NOT NULL DEFAULT 'PENDING',
  unit_price_paise INTEGER CHECK (unit_price_paise > 0),
  seller_note      TEXT,
  -- The private listing made when the kitchen accepts.
  offer_listing_id UUID UNIQUE REFERENCES listings (id),
  responded_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (customer_id <> seller_id),
  CHECK (status NOT IN ('ACCEPTED', 'ORDERED') OR (unit_price_paise IS NOT NULL AND offer_listing_id IS NOT NULL))
);
CREATE INDEX bulk_requests_customer_idx ON bulk_requests (customer_id, created_at DESC);
CREATE INDEX bulk_requests_seller_idx ON bulk_requests (seller_id, status, created_at DESC);
