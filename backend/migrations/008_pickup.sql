-- A seller offers home delivery, pickup from the kitchen, or both.
ALTER TABLE listings
  ADD COLUMN offers_delivery BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN offers_pickup BOOLEAN NOT NULL DEFAULT FALSE,
  ADD CONSTRAINT listings_offers_a_way CHECK (offers_delivery OR offers_pickup);

CREATE TYPE fulfilment AS ENUM ('DELIVERY', 'PICKUP');
ALTER TABLE orders
  ADD COLUMN fulfilment fulfilment NOT NULL DEFAULT 'DELIVERY',
  ALTER COLUMN delivery_address DROP NOT NULL,
  -- The customer shows it at the kitchen, as they would give it to a delivery partner.
  ADD COLUMN pickup_code TEXT CHECK (pickup_code ~ '^\d{4}$'),
  ADD COLUMN wrong_pickup_codes INTEGER NOT NULL DEFAULT 0,
  -- Why the admin completed a pickup without the code.
  ADD COLUMN completed_note TEXT,
  ADD CONSTRAINT orders_delivery_has_address CHECK ((fulfilment = 'DELIVERY') = (delivery_address IS NOT NULL)),
  ADD CONSTRAINT orders_pickup_has_code CHECK ((fulfilment = 'PICKUP') = (pickup_code IS NOT NULL)),
  ADD CONSTRAINT orders_pickup_is_free CHECK (fulfilment = 'DELIVERY' OR delivery_charge_paise = 0);
