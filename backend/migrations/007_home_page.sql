-- Kinds of food shown on the home page. The emoji is used until the admin uploads a photo.
CREATE TABLE categories (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  emoji      TEXT NOT NULL,
  image_key  TEXT,
  position   INTEGER NOT NULL,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categories_name_key ON categories (lower(name));

INSERT INTO categories (name, emoji, position) VALUES
  ('Dosa', '🥞', 0), ('Idli', '🍚', 1), ('Biryani', '🍛', 2), ('Thali', '🍽️', 3),
  ('Roti', '🫓', 4), ('Paneer', '🥘', 5), ('Snacks', '🥟', 6), ('Sweet', '🍮', 7);

ALTER TABLE listings ADD COLUMN category_id UUID REFERENCES categories (id) ON DELETE SET NULL;
CREATE INDEX listings_category_idx ON listings (category_id);

-- The large picture at the top of the home page. Empty means the built-in drawing.
ALTER TABLE platform_settings ADD COLUMN hero_image_key TEXT;
