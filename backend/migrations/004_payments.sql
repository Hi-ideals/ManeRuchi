-- The platform's share of the food total, in hundredths of a percent (1000 = 10%).
ALTER TABLE platform_settings
  ADD COLUMN commission_bps INTEGER NOT NULL DEFAULT 1000 CHECK (commission_bps BETWEEN 0 AND 5000);

-- The commission is fixed when the order is placed, so a later change of rate never affects it.
ALTER TABLE orders
  ADD COLUMN commission_paise INTEGER,
  ADD COLUMN razorpay_order_id TEXT UNIQUE,
  ADD COLUMN cancel_reason TEXT;
UPDATE orders SET commission_paise = round(quantity * unit_price_paise * 0.10);
ALTER TABLE orders
  ALTER COLUMN commission_paise SET NOT NULL,
  ADD CHECK (commission_paise BETWEEN 0 AND quantity * unit_price_paise);

CREATE TYPE payment_status AS ENUM ('CAPTURED', 'FAILED');
CREATE TABLE payments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id            UUID NOT NULL REFERENCES orders (id),
  razorpay_payment_id TEXT NOT NULL UNIQUE,
  amount_paise        INTEGER NOT NULL CHECK (amount_paise > 0),
  method              TEXT,
  status              payment_status NOT NULL,
  error_description   TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payments_order_idx ON payments (order_id);

-- QUEUED: not yet accepted by Razorpay. PENDING: accepted, money on its way.
CREATE TYPE refund_status AS ENUM ('QUEUED', 'PENDING', 'PROCESSED', 'FAILED');
CREATE TABLE refunds (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Full refunds only, so a payment has at most one.
  payment_id         UUID NOT NULL UNIQUE REFERENCES payments (id),
  razorpay_refund_id TEXT UNIQUE,
  amount_paise       INTEGER NOT NULL CHECK (amount_paise > 0),
  reason             TEXT NOT NULL,
  status             refund_status NOT NULL DEFAULT 'QUEUED',
  -- NULL when the system refunded automatically.
  created_by         UUID REFERENCES users (id),
  attempts           INTEGER NOT NULL DEFAULT 0,
  last_error         TEXT,
  next_check_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX refunds_open_idx ON refunds (next_check_at) WHERE status IN ('QUEUED', 'PENDING');

CREATE TABLE payout_accounts (
  user_id        UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  holder_name    TEXT NOT NULL,
  account_number TEXT,
  ifsc           TEXT,
  upi_id         TEXT,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((account_number IS NULL) = (ifsc IS NULL)),
  CHECK (account_number IS NOT NULL OR upi_id IS NOT NULL)
);

CREATE TYPE payout_method AS ENUM ('BANK', 'UPI');
-- A transfer the admin made outside the platform and recorded here.
CREATE TABLE payouts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users (id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  method       payout_method NOT NULL,
  -- The bank's or UPI app's transaction number.
  reference    TEXT NOT NULL CONSTRAINT payouts_reference_key UNIQUE,
  -- Copy of the account details at that time.
  paid_to      JSONB NOT NULL,
  note         TEXT NOT NULL DEFAULT '',
  paid_by      UUID NOT NULL REFERENCES users (id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX payouts_user_idx ON payouts (user_id, created_at DESC);

CREATE TYPE earning_kind AS ENUM ('SELLER', 'DELIVERY');
-- What the platform owes for each delivered order.
CREATE TABLE earnings (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         UUID NOT NULL REFERENCES orders (id),
  user_id          UUID NOT NULL REFERENCES users (id),
  kind             earning_kind NOT NULL,
  gross_paise      INTEGER NOT NULL CHECK (gross_paise >= 0),
  commission_paise INTEGER NOT NULL CHECK (commission_paise BETWEEN 0 AND gross_paise),
  net_paise        INTEGER NOT NULL GENERATED ALWAYS AS (gross_paise - commission_paise) STORED,
  payout_id        UUID REFERENCES payouts (id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (order_id, kind)
);
CREATE INDEX earnings_user_idx ON earnings (user_id, created_at DESC);
CREATE INDEX earnings_unpaid_idx ON earnings (user_id) WHERE payout_id IS NULL;
