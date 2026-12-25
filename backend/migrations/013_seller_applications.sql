-- Selling needs an admin's approval, like delivering. A user first sends a short form with their
-- photo and Aadhaar card; only once approved can they open a kitchen and sell food.
CREATE TABLE seller_applications (
  user_id          UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  address          TEXT,
  date_of_birth    DATE,
  -- Only the last 4 digits: the full Aadhaar number is never stored.
  aadhaar_last4    TEXT CHECK (aadhaar_last4 ~ '^\d{4}$'),
  approval_status  approval_status NOT NULL DEFAULT 'PENDING',
  rejection_reason TEXT,
  reviewed_by      UUID REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at      TIMESTAMPTZ,
  submitted_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (approval_status <> 'APPROVED' OR submitted_at IS NOT NULL)
);
CREATE INDEX seller_applications_waiting_idx ON seller_applications (approval_status, submitted_at);

-- Kept outside the public uploads folder: only the user and admins can open them.
CREATE TABLE seller_documents (
  user_id    UUID NOT NULL REFERENCES seller_applications (user_id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('PHOTO', 'AADHAAR_FRONT')),
  file_key   TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind)
);

-- Kitchens that opened before this form count as approved.
INSERT INTO seller_applications (user_id, approval_status, submitted_at, reviewed_at, created_at)
SELECT user_id, 'APPROVED', created_at, created_at, created_at FROM seller_profiles;
