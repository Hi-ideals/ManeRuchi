-- The time the seller promises the food, India time. Older food and bulk offers have none.
ALTER TABLE listings ADD COLUMN delivery_time TIME;
ALTER TABLE orders ADD COLUMN delivery_time TIME;
