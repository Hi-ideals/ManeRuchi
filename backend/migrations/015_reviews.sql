-- A customer rates the food from a finished order: 1 to 5 stars and, if they like, a few words.
-- One review per order, which they can change later. A dish is the kitchen's food of the same name,
-- so a dish put on sale again keeps its stars.
CREATE TABLE reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID NOT NULL UNIQUE REFERENCES orders (id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES users (id),
  seller_id   UUID NOT NULL REFERENCES users (id),
  listing_id  UUID NOT NULL REFERENCES listings (id),
  -- Copied from the order, so the dish is found by its name.
  title       TEXT NOT NULL,
  rating      SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT NOT NULL DEFAULT '' CHECK (length(comment) <= 1000),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reviews_dish_idx ON reviews (seller_id, lower(title));
CREATE INDEX reviews_seller_idx ON reviews (seller_id, created_at DESC);
CREATE INDEX reviews_customer_idx ON reviews (customer_id);
CREATE INDEX reviews_recent_idx ON reviews (created_at DESC);
