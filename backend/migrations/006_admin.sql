-- The customer tells this code to the partner at the door.
ALTER TABLE deliveries
  ADD COLUMN code TEXT,
  ADD COLUMN wrong_codes INTEGER NOT NULL DEFAULT 0,
  -- Why an admin completed the delivery without the code.
  ADD COLUMN completed_note TEXT;
UPDATE deliveries SET code = lpad(floor(random() * 10000)::int::text, 4, '0');
ALTER TABLE deliveries ALTER COLUMN code SET NOT NULL, ADD CHECK (code ~ '^\d{4}$');

-- Part of a refund that the admin takes from the seller's earning.
ALTER TABLE earnings ADD COLUMN deduction_paise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE earnings DROP COLUMN net_paise;
ALTER TABLE earnings
  ADD COLUMN net_paise INTEGER NOT NULL
    GENERATED ALWAYS AS (gross_paise - commission_paise - deduction_paise) STORED,
  ADD CHECK (deduction_paise BETWEEN 0 AND gross_paise - commission_paise);

ALTER TABLE listings ADD COLUMN removal_reason TEXT;

CREATE TYPE complaint_status AS ENUM ('OPEN', 'RESOLVED');
CREATE TABLE complaints (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID NOT NULL REFERENCES orders (id),
  raised_by   UUID NOT NULL REFERENCES users (id),
  status      complaint_status NOT NULL DEFAULT 'OPEN',
  resolved_by UUID REFERENCES users (id),
  resolved_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX complaints_one_open_key ON complaints (order_id, raised_by) WHERE status = 'OPEN';
CREATE INDEX complaints_status_idx ON complaints (status, created_at DESC);
CREATE INDEX complaints_user_idx ON complaints (raised_by, created_at DESC);

CREATE TABLE complaint_messages (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES complaints (id),
  author_id    UUID NOT NULL REFERENCES users (id),
  body         TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX complaint_messages_idx ON complaint_messages (complaint_id, created_at);

CREATE INDEX orders_paid_at_idx ON orders (paid_at) WHERE paid_at IS NOT NULL;
