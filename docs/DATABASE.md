# Mane Ruchi: Database Design

This is the full target design. Tables are created in the phase that needs them, so `backend/migrations/` is the exact source of truth for what exists today.

```mermaid
erDiagram
  users ||--o{ refresh_tokens : has
  users ||--o| delivery_partners : "is (DELIVERY)"
  users ||--o| seller_profiles : "sells as (USER)"
  users ||--o{ addresses : saves
  users ||--o{ listings : posts
  users ||--o{ orders : places
  users ||--o{ notifications : receives
  listings ||--o{ listing_images : has
  listings ||--o{ orders : "ordered in"
  orders ||--o{ order_status_history : logs
  orders ||--o{ payments : "paid by"
  payments ||--o| refunds : has
  users ||--o| payout_accounts : "is paid to"
  orders ||--o{ earnings : earns
  users ||--o{ earnings : receives
  payouts ||--|{ earnings : covers
  orders ||--o| deliveries : "delivered by"
  delivery_partners ||--o{ deliveries : accepts
  deliveries ||--o{ delivery_events : logs
  orders ||--o{ complaints : about
  complaints ||--|{ complaint_messages : has

  users {
    uuid id PK
    text full_name
    text email UK
    text phone UK
    text password_hash
    enum role "USER, DELIVERY, ADMIN"
    enum status "ACTIVE, BLOCKED"
    int token_version
  }
  refresh_tokens {
    uuid id PK
    uuid user_id FK
    uuid family_id
    text token_hash UK
    timestamptz expires_at
    timestamptz revoked_at
  }
  delivery_partners {
    uuid user_id PK,FK
    enum vehicle_type
    text vehicle_number
    text pincode
    enum approval_status "PENDING, APPROVED, REJECTED"
    uuid reviewed_by FK
    boolean is_online
  }
  seller_profiles {
    uuid user_id PK,FK
    text kitchen_name
    text description
    text pickup_address
    text city
    text pincode
  }
  addresses {
    uuid id PK
    uuid user_id FK
    text recipient_name
    text phone
    text line1
    boolean is_default
    text city
    text pincode
  }
  listings {
    uuid id PK
    uuid seller_id FK
    uuid category_id FK "optional"
    text title
    text description
    enum food_type "only VEG is accepted"
    int price_paise
    int quantity_total
    int quantity_available "CHECK 0..total"
    date preparation_date
    date delivery_date
    timestamptz order_deadline
    enum status "DRAFT, PUBLISHED, CLOSED, REMOVED"
  }
  categories {
    uuid id PK
    text name UK
    text emoji "shown until there is a photo"
    text image_key
    int position
    boolean is_active
  }
  listing_images {
    uuid id PK
    uuid listing_id FK
    text file_key UK
    int position
  }
  orders {
    uuid id PK
    bigint order_number UK
    uuid customer_id FK
    uuid seller_id FK
    uuid listing_id FK
    uuid idempotency_key "UK with customer_id"
    int quantity
    int unit_price_paise
    int delivery_charge_paise
    int total_paise
    int commission_paise
    text razorpay_order_id UK
    jsonb delivery_address "copied at order time"
    enum status
    timestamptz reserved_until
    timestamptz paid_at
  }
  order_status_history {
    bigint id PK
    uuid order_id FK
    enum from_status
    enum to_status
    uuid changed_by FK
  }
  payments {
    uuid id PK
    uuid order_id FK
    text razorpay_payment_id UK
    int amount_paise
    enum status "CAPTURED, FAILED"
  }
  refunds {
    uuid id PK
    uuid payment_id FK,UK
    text razorpay_refund_id UK
    int amount_paise
    enum status "QUEUED, PENDING, PROCESSED, FAILED"
  }
  payout_accounts {
    uuid user_id PK,FK
    text holder_name
    text account_number
    text ifsc
    text upi_id
  }
  earnings {
    uuid id PK
    uuid order_id FK
    uuid user_id FK
    enum kind "SELLER, DELIVERY"
    int gross_paise
    int commission_paise
    int deduction_paise
    int net_paise
    uuid payout_id FK "null until paid"
  }
  payouts {
    uuid id PK
    uuid user_id FK
    int amount_paise
    enum method "BANK, UPI"
    text reference UK
    jsonb paid_to
    uuid paid_by FK
  }
  deliveries {
    uuid order_id PK,FK
    uuid partner_id FK "null until accepted"
    text code "shown only to the customer"
    int wrong_codes
    enum status "OPEN, ACCEPTED, PICKED_UP, DELIVERED, CANCELLED"
  }
  delivery_events {
    bigint id PK
    uuid order_id FK
    uuid partner_id FK
    enum event "ACCEPTED, ASSIGNED, REMOVED"
    uuid changed_by FK
  }
  complaints {
    uuid id PK
    uuid order_id FK
    uuid raised_by FK
    enum status "OPEN, RESOLVED"
    uuid resolved_by FK
  }
  complaint_messages {
    uuid id PK
    uuid complaint_id FK
    uuid author_id FK
    text body
  }
  notifications {
    uuid id PK
    uuid user_id FK
    text type
    text title
    text body
    uuid order_id FK
    timestamptz read_at
  }
```

`platform_settings` stands alone with one row: delivery charge, minutes to pay, delivery area rule and commission. Repeated webhooks need no table of their own, because a unique `razorpay_payment_id` counts each payment once.

## Rules

- Order rows copy the price, title and address, so later edits never change history.
- Orders and payments are never deleted. Foreign keys to them use `RESTRICT`.
- Browse queries use a partial index on published listings by delivery date.
