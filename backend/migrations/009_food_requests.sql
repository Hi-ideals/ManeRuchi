-- Customers asking a kitchen to make sold-out or past food again.
CREATE TABLE food_requests (
  listing_id  UUID NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (listing_id, customer_id)
);
CREATE INDEX food_requests_customer_idx ON food_requests (customer_id);

-- "Sell it again" remembers the earlier food, so its requests are answered.
ALTER TABLE listings ADD COLUMN copied_from UUID REFERENCES listings (id) ON DELETE SET NULL;

-- A notification can point to food as well as to an order.
ALTER TABLE notifications ADD COLUMN listing_id UUID REFERENCES listings (id) ON DELETE SET NULL;
