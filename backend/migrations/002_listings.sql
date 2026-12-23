CREATE TYPE food_type AS ENUM ('VEG', 'EGG', 'NON_VEG');
CREATE TYPE listing_status AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED', 'REMOVED');

CREATE TABLE seller_profiles (
  user_id        UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  kitchen_name   TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  -- Shown to the assigned delivery partner, never to the public.
  pickup_address TEXT NOT NULL,
  city           TEXT NOT NULL,
  pincode        TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX seller_profiles_city_idx ON seller_profiles (lower(city));
CREATE INDEX seller_profiles_pincode_idx ON seller_profiles (pincode);

CREATE TABLE listings (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id          UUID NOT NULL REFERENCES seller_profiles (user_id),
  title              TEXT NOT NULL,
  description        TEXT NOT NULL,
  food_type          food_type NOT NULL,
  price_paise        INTEGER NOT NULL CHECK (price_paise > 0),
  quantity_total     INTEGER NOT NULL CHECK (quantity_total > 0),
  quantity_available INTEGER NOT NULL,
  preparation_date   DATE NOT NULL,
  delivery_date      DATE NOT NULL,
  order_deadline     TIMESTAMPTZ NOT NULL,
  status             listing_status NOT NULL DEFAULT 'DRAFT',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Last line of defence against overselling.
  CONSTRAINT listings_stock_check CHECK (quantity_available BETWEEN 0 AND quantity_total),
  CHECK (preparation_date <= delivery_date)
);
CREATE INDEX listings_browse_idx ON listings (delivery_date, order_deadline) WHERE status = 'PUBLISHED';
CREATE INDEX listings_seller_idx ON listings (seller_id, created_at DESC);

CREATE TABLE listing_images (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  -- File name without extension. Each image has a full and a thumbnail file.
  file_key   TEXT NOT NULL UNIQUE,
  position   INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX listing_images_listing_idx ON listing_images (listing_id, position);
