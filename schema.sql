CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username citext NOT NULL UNIQUE CHECK (username ~ '^[A-Za-z0-9_.-]{3,24}$'),
  email citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  recovery_code_hash bytea NOT NULL UNIQUE,      -- HMAC of the 24-char code; plaintext is never stored
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'support' CHECK (role IN ('owner','manager','support')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,                  -- SHA-256 of the cookie token
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  ip inet, user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON sessions (user_id);

CREATE TABLE login_attempts (
  id bigserial PRIMARY KEY,
  identifier text NOT NULL, ip inet,
  success boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON login_attempts (identifier, created_at);
CREATE INDEX ON login_attempts (ip, created_at);

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL, description text, category text, logo_url text,
  price_cents int, currency text DEFAULT 'USD',
  visible boolean NOT NULL DEFAULT true,
  available boolean NOT NULL DEFAULT true,
  daily_replacement_limit int NOT NULL DEFAULT 7,
  transferable boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products,
  payload_enc bytea NOT NULL,                    -- AES-256-GCM: license key / credentials
  instructions text,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','assigned','disabled','expired')),
  assigned_to uuid REFERENCES users, assigned_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON inventory (product_id, status);

CREATE TABLE redeem_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code char(16) NOT NULL UNIQUE,                 -- stored normalized: 16 uppercase alphanumerics, no separators
  product_id uuid NOT NULL REFERENCES products,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled','expired')),
  expires_at timestamptz,
  max_redemptions int NOT NULL DEFAULT 1 CHECK (max_redemptions >= 1),
  redeemed_count int NOT NULL DEFAULT 0,
  created_by uuid REFERENCES admin_users,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (redeemed_count <= max_redemptions)
);
CREATE INDEX ON redeem_keys (product_id, status);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  product_id uuid NOT NULL REFERENCES products,
  inventory_id uuid REFERENCES inventory,        -- currently delivered item
  delivery_status text NOT NULL DEFAULT 'delivered' CHECK (delivery_status IN ('pending','delivered','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON orders (user_id, created_at DESC);

CREATE TABLE redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_id uuid NOT NULL REFERENCES redeem_keys,
  user_id uuid NOT NULL REFERENCES users,
  order_id uuid NOT NULL REFERENCES orders,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key_id, user_id)                       -- one user can't redeem the same key twice
);

CREATE TABLE account_replacements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders,
  user_id uuid NOT NULL REFERENCES users,
  old_inventory_id uuid NOT NULL REFERENCES inventory,
  new_inventory_id uuid NOT NULL REFERENCES inventory,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON account_replacements (user_id, created_at);   -- daily-limit check

CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  product_id uuid REFERENCES products,
  subject text NOT NULL, body text NOT NULL, category text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience text NOT NULL CHECK (audience IN ('customer','admin')),
  user_id uuid REFERENCES users ON DELETE CASCADE,   -- null for admin-wide notices
  title text NOT NULL, body text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  admin_id uuid REFERENCES admin_users,
  action text NOT NULL, entity_type text, entity_id text,
  meta jsonb, ip inet,
  created_at timestamptz NOT NULL DEFAULT now()
);
