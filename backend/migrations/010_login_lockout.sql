-- One login form serves every kind of account, so each account also guards itself:
-- after too many wrong passwords it is locked for a while, wherever the guesses come from.
ALTER TABLE users
  ADD COLUMN failed_logins INT NOT NULL DEFAULT 0 CHECK (failed_logins >= 0),
  ADD COLUMN locked_until TIMESTAMPTZ;
