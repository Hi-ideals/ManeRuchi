-- Where the partner works. Requests come from kitchens in the same PIN area.
ALTER TABLE delivery_partners ADD COLUMN pincode TEXT;

CREATE TYPE delivery_status AS ENUM ('OPEN', 'ACCEPTED', 'PICKED_UP', 'DELIVERED', 'CANCELLED');
-- One row per paid order.
CREATE TABLE deliveries (
  order_id     UUID PRIMARY KEY REFERENCES orders (id),
  partner_id   UUID REFERENCES delivery_partners (user_id),
  status       delivery_status NOT NULL DEFAULT 'OPEN',
  accepted_at  TIMESTAMPTZ,
  picked_up_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'OPEN' OR partner_id IS NULL),
  CHECK (status NOT IN ('ACCEPTED', 'PICKED_UP', 'DELIVERED') OR partner_id IS NOT NULL)
);
CREATE INDEX deliveries_partner_idx ON deliveries (partner_id, status);
CREATE INDEX deliveries_open_idx ON deliveries (created_at) WHERE status = 'OPEN';
INSERT INTO deliveries (order_id) SELECT id FROM orders WHERE status IN ('PAID', 'PREPARING', 'READY');

CREATE TYPE delivery_event AS ENUM ('ACCEPTED', 'ASSIGNED', 'REMOVED');
-- Who was responsible for an order, and when that changed.
CREATE TABLE delivery_events (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   UUID NOT NULL REFERENCES deliveries (order_id),
  partner_id UUID NOT NULL REFERENCES delivery_partners (user_id),
  event      delivery_event NOT NULL,
  changed_by UUID NOT NULL REFERENCES users (id),
  note       TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX delivery_events_order_idx ON delivery_events (order_id, id);

CREATE TABLE notifications (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  order_id   UUID REFERENCES orders (id),
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE read_at IS NULL;
