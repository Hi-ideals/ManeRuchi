CREATE TYPE user_role AS ENUM ('USER', 'DELIVERY', 'ADMIN');
CREATE TYPE user_status AS ENUM ('ACTIVE', 'BLOCKED');
CREATE TYPE vehicle_type AS ENUM ('BICYCLE', 'SCOOTER', 'MOTORCYCLE', 'CAR');
CREATE TYPE approval_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name     TEXT NOT NULL,
  email         TEXT NOT NULL CHECK (email = lower(email)),
  phone         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          user_role NOT NULL DEFAULT 'USER',
  status        user_status NOT NULL DEFAULT 'ACTIVE',
  -- Raised to invalidate every access token already issued to the account.
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_phone_key UNIQUE (phone)
);

CREATE TABLE delivery_partners (
  user_id          UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  vehicle_type     vehicle_type NOT NULL,
  vehicle_number   TEXT,
  approval_status  approval_status NOT NULL DEFAULT 'PENDING',
  rejection_reason TEXT,
  reviewed_by      UUID REFERENCES users (id),
  reviewed_at      TIMESTAMPTZ,
  is_online        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (vehicle_type = 'BICYCLE' OR vehicle_number IS NOT NULL),
  CHECK (NOT is_online OR approval_status = 'APPROVED')
);
CREATE INDEX delivery_partners_approval_idx ON delivery_partners (approval_status, created_at);

CREATE TABLE refresh_tokens (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- All tokens descended from one login share a family.
  family_id  UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);
