-- When an admin deletes someone who has order or money history, the account row stays so those
-- records stay whole, but every personal detail is erased. This marks such an account.
ALTER TABLE users ADD COLUMN deleted_at TIMESTAMPTZ;
