-- A delivery partner first opens a plain account, then sends an approval form with their details
-- and identity documents. Only an admin's approval lets them go online.
ALTER TABLE delivery_partners
  ALTER COLUMN vehicle_type DROP NOT NULL,
  DROP CONSTRAINT delivery_partners_check,
  ADD COLUMN address TEXT,
  ADD COLUMN date_of_birth DATE,
  ADD COLUMN licence_number TEXT,
  -- Only the last 4 digits: the full Aadhaar number is never stored.
  ADD COLUMN aadhaar_last4 TEXT CHECK (aadhaar_last4 ~ '^\d{4}$'),
  ADD COLUMN submitted_at TIMESTAMPTZ;

-- Partners from before this form had already given their vehicle and area.
UPDATE delivery_partners SET submitted_at = created_at;

ALTER TABLE delivery_partners
  ADD CONSTRAINT delivery_partners_vehicle_number
    CHECK (vehicle_type IS NULL OR vehicle_type = 'BICYCLE' OR vehicle_number IS NOT NULL),
  ADD CONSTRAINT delivery_partners_sent_complete
    CHECK (submitted_at IS NULL OR (vehicle_type IS NOT NULL AND pincode IS NOT NULL)),
  ADD CONSTRAINT delivery_partners_approved_sent
    CHECK (approval_status <> 'APPROVED' OR submitted_at IS NOT NULL);

-- Kept outside the public uploads folder: only the partner and admins can open them.
CREATE TABLE partner_documents (
  partner_id UUID NOT NULL REFERENCES delivery_partners (user_id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('PHOTO', 'AADHAAR_FRONT', 'AADHAAR_BACK', 'LICENCE')),
  file_key   TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (partner_id, kind)
);
