-- Always exactly one row.
CREATE TABLE platform_settings (
  id                    BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  delivery_charge_paise INTEGER NOT NULL DEFAULT 3000 CHECK (delivery_charge_paise >= 0),
  -- How long stock is held for an order that is not paid yet.
  reservation_minutes   INTEGER NOT NULL DEFAULT 15 CHECK (reservation_minutes BETWEEN 5 AND 120),
  -- Deliver only where the first three PIN digits match the seller's.
  same_pin_area_only    BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO platform_settings DEFAULT VALUES;

CREATE TABLE addresses (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  label          TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  phone          TEXT NOT NULL,
  line1          TEXT NOT NULL,
  landmark       TEXT NOT NULL DEFAULT '',
  city           TEXT NOT NULL,
  pincode        TEXT NOT NULL,
  is_default     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX addresses_user_idx ON addresses (user_id, created_at DESC);
CREATE UNIQUE INDEX addresses_one_default_idx ON addresses (user_id) WHERE is_default;

CREATE TYPE order_status AS ENUM (
  'PENDING_PAYMENT', 'PAID', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED',
  'CANCELLED', 'EXPIRED'
);

CREATE TABLE orders (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number          BIGINT GENERATED ALWAYS AS IDENTITY (START WITH 100001) UNIQUE,
  customer_id           UUID NOT NULL REFERENCES users (id),
  seller_id             UUID NOT NULL REFERENCES seller_profiles (user_id),
  listing_id            UUID NOT NULL REFERENCES listings (id),
  idempotency_key       UUID NOT NULL,
  -- Copied from the listing and address, so later edits never change an order.
  title                 TEXT NOT NULL,
  food_type             food_type NOT NULL,
  preparation_date      DATE NOT NULL,
  delivery_date         DATE NOT NULL,
  delivery_address      JSONB NOT NULL,
  quantity              INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_paise      INTEGER NOT NULL CHECK (unit_price_paise > 0),
  delivery_charge_paise INTEGER NOT NULL CHECK (delivery_charge_paise >= 0),
  total_paise           INTEGER NOT NULL,
  status                order_status NOT NULL DEFAULT 'PENDING_PAYMENT',
  reserved_until        TIMESTAMPTZ NOT NULL,
  paid_at               TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT orders_idempotency_key UNIQUE (customer_id, idempotency_key),
  CHECK (total_paise = quantity * unit_price_paise + delivery_charge_paise),
  CHECK (customer_id <> seller_id)
);
CREATE INDEX orders_customer_idx ON orders (customer_id, created_at DESC);
CREATE INDEX orders_seller_idx ON orders (seller_id, delivery_date) WHERE paid_at IS NOT NULL;
CREATE INDEX orders_listing_idx ON orders (listing_id);
CREATE INDEX orders_unpaid_idx ON orders (reserved_until) WHERE status = 'PENDING_PAYMENT';

CREATE TABLE order_status_history (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    UUID NOT NULL REFERENCES orders (id),
  from_status order_status,
  to_status   order_status NOT NULL,
  -- NULL when the system made the change.
  changed_by  UUID REFERENCES users (id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX order_status_history_order_idx ON order_status_history (order_id, id);
