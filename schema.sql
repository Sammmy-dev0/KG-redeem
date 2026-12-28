CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username citext NOT NULL UNIQUE CHECK (username ~ '^[A-Za-z0-9_.-]{3,24}$'),
  email citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  recovery_code_hash bytea NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  discord_id text UNIQUE,
  timezone text,
  timezone_updated_at timestamptz,
  totp_secret_enc bytea,
  totp_pending_enc bytea,
  totp_enabled boolean NOT NULL DEFAULT false,
  totp_last_step bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS discord_id text UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone_updated_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret_enc bytea;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_pending_enc bytea;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_last_step bigint;

CREATE TABLE IF NOT EXISTS admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'support' CHECK (role IN ('owner','manager','support')),
  active boolean NOT NULL DEFAULT true,
  totp_secret_enc bytea,
  totp_pending_enc bytea,
  totp_enabled boolean NOT NULL DEFAULT false,
  totp_recovery_hashes jsonb NOT NULL DEFAULT '[]'::jsonb,
  totp_last_step bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_secret_enc bytea;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_pending_enc bytea;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_recovery_hashes jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS totp_last_step bigint;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  ttl_seconds int NOT NULL DEFAULT 2592000,
  ip inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ttl_seconds int NOT NULL DEFAULT 2592000;
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash bytea PRIMARY KEY,
  admin_id uuid NOT NULL REFERENCES admin_users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  ip inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_sessions_admin_id_idx ON admin_sessions (admin_id);

CREATE TABLE IF NOT EXISTS login_attempts (
  id bigserial PRIMARY KEY,
  identifier text NOT NULL,
  ip inet,
  success boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_attempts_id_idx ON login_attempts (identifier, created_at);
CREATE INDEX IF NOT EXISTS login_attempts_ip_idx ON login_attempts (ip, created_at);

CREATE TABLE IF NOT EXISTS uploaded_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mime_type text NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text,
  category text,
  logo_url text,
  price_cents int,
  currency text DEFAULT 'USD',
  visible boolean NOT NULL DEFAULT true,
  available boolean NOT NULL DEFAULT true,
  daily_replacement_limit int NOT NULL DEFAULT 10,
  transferable boolean NOT NULL DEFAULT false,
  transfer_rules text,
  delivery_instructions text,
  delivery_order text NOT NULL DEFAULT 'fifo' CHECK (delivery_order IN ('fifo','lifo','random')),
  low_stock_threshold int NOT NULL DEFAULT 5,
  purchase_url text,
  walkthrough_android_url text,
  walkthrough_ios_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE products ADD COLUMN IF NOT EXISTS delivery_instructions text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS delivery_order text NOT NULL DEFAULT 'fifo';
ALTER TABLE products ADD COLUMN IF NOT EXISTS low_stock_threshold int NOT NULL DEFAULT 5;
ALTER TABLE products ADD COLUMN IF NOT EXISTS purchase_url text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS walkthrough_android_url text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS walkthrough_ios_url text;
ALTER TABLE products ALTER COLUMN daily_replacement_limit SET DEFAULT 10;

CREATE TABLE IF NOT EXISTS inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products ON DELETE CASCADE,
  payload_enc bytea NOT NULL,
  payload_hash bytea,
  instructions text,
  notices text,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','assigned','disabled','expired')),
  assigned_to uuid REFERENCES users,
  assigned_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS payload_hash bytea;
CREATE INDEX IF NOT EXISTS inventory_product_status_idx ON inventory (product_id, status);
CREATE INDEX IF NOT EXISTS inventory_product_hash_idx ON inventory (product_id, payload_hash);

CREATE TABLE IF NOT EXISTS stock_history (
  id bigserial PRIMARY KEY,
  product_id uuid REFERENCES products ON DELETE CASCADE,
  inventory_id uuid REFERENCES inventory ON DELETE SET NULL,
  admin_id uuid REFERENCES admin_users,
  action text NOT NULL,
  item_count int NOT NULL DEFAULT 0,
  delta int NOT NULL DEFAULT 0,
  details text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE stock_history ADD COLUMN IF NOT EXISTS inventory_id uuid REFERENCES inventory ON DELETE SET NULL;
ALTER TABLE stock_history ADD COLUMN IF NOT EXISTS delta int NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS stock_history_product_idx ON stock_history (product_id, created_at DESC);

CREATE TABLE IF NOT EXISTS redeem_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(32) NOT NULL UNIQUE,
  product_id uuid NOT NULL REFERENCES products,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled','expired')),
  expires_at timestamptz,
  max_redemptions int NOT NULL DEFAULT 1 CHECK (max_redemptions >= 1),
  redeemed_count int NOT NULL DEFAULT 0,
  created_by uuid REFERENCES admin_users,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (redeemed_count <= max_redemptions)
);
CREATE INDEX IF NOT EXISTS redeem_keys_product_status_idx ON redeem_keys (product_id, status);

CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  product_id uuid NOT NULL REFERENCES products,
  inventory_id uuid REFERENCES inventory,
  delivery_status text NOT NULL DEFAULT 'delivered' CHECK (delivery_status IN ('pending','delivered','failed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_user_created_idx ON orders (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_id uuid NOT NULL REFERENCES redeem_keys,
  user_id uuid NOT NULL REFERENCES users,
  order_id uuid NOT NULL REFERENCES orders,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key_id, user_id)
);

CREATE TABLE IF NOT EXISTS account_replacements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders,
  user_id uuid NOT NULL REFERENCES users,
  old_inventory_id uuid NOT NULL REFERENCES inventory,
  new_inventory_id uuid NOT NULL REFERENCES inventory,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_replacements_user_created_idx ON account_replacements (user_id, created_at);

CREATE TABLE IF NOT EXISTS entitlement_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders,
  from_user_id uuid NOT NULL REFERENCES users,
  to_user_id uuid NOT NULL REFERENCES users,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS entitlement_transfers_order_idx ON entitlement_transfers (order_id, created_at DESC);

CREATE SEQUENCE IF NOT EXISTS support_ticket_seq START WITH 10245;

CREATE TABLE IF NOT EXISTS support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code text UNIQUE NOT NULL DEFAULT ('TKT-' || nextval('support_ticket_seq')::text),
  user_id uuid NOT NULL REFERENCES users,
  product_id uuid REFERENCES products,
  subject text NOT NULL,
  body text NOT NULL,
  category text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','waiting_customer','resolved','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS ticket_code text;
ALTER TABLE support_tickets ALTER COLUMN ticket_code SET DEFAULT ('TKT-' || nextval('support_ticket_seq')::text);
UPDATE support_tickets SET ticket_code = 'TKT-' || nextval('support_ticket_seq')::text WHERE ticket_code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_code_uidx ON support_tickets (ticket_code);
ALTER TABLE support_tickets DROP CONSTRAINT IF EXISTS support_tickets_status_check;
UPDATE support_tickets SET status = 'waiting_customer' WHERE status = 'pending';
ALTER TABLE support_tickets ADD CONSTRAINT support_tickets_status_check CHECK (status IN ('open','in_progress','waiting_customer','resolved','closed'));
CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON support_tickets (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('customer','admin')),
  sender_id uuid NOT NULL,
  author_name text,
  body text NOT NULL,
  attachment_id uuid REFERENCES uploaded_assets,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS author_name text;
CREATE INDEX IF NOT EXISTS support_messages_ticket_idx ON support_messages (ticket_id, created_at ASC);

CREATE TABLE IF NOT EXISTS support_message_attachments (
  message_id uuid NOT NULL REFERENCES support_messages ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES uploaded_assets ON DELETE CASCADE,
  filename text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, asset_id)
);
CREATE INDEX IF NOT EXISTS support_message_attachments_asset_idx ON support_message_attachments (asset_id);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience text NOT NULL CHECK (audience IN ('customer','admin')),
  user_id uuid REFERENCES users ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_audience_idx ON notifications (audience, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id bigserial PRIMARY KEY,
  admin_id uuid REFERENCES admin_users,
  action text NOT NULL,
  entity_type text,
  entity_id text,
  meta jsonb,
  ip inet,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS site_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name text NOT NULL DEFAULT 'Kami Games Keys',
  logo_url text,
  description text NOT NULL DEFAULT 'Authorized digital product key redemption and instant delivery.',
  banner_text text DEFAULT '',
  bg_color text NOT NULL DEFAULT '#071B10',
  secondary_color text NOT NULL DEFAULT '#102719',
  card_color text NOT NULL DEFAULT '#153522',
  accent_color text NOT NULL DEFAULT '#65D99A',
  support_email text NOT NULL DEFAULT 'support@example.com',
  terms_text text NOT NULL DEFAULT 'Products delivered through this platform are subject to vendor terms and authorized distribution agreements.',
  privacy_text text NOT NULL DEFAULT 'We store only the minimum account details required to authenticate your session and deliver your products. Credentials are encrypted at rest.',
  maintenance_mode boolean NOT NULL DEFAULT false,
  theme text NOT NULL DEFAULT 'classic' CHECK (theme IN ('classic','aura','onyx','sellearn','halftone','prime')),
  admin_discord_webhook_enc bytea,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT 'classic';
ALTER TABLE site_settings DROP CONSTRAINT IF EXISTS site_settings_theme_check;
ALTER TABLE site_settings ADD CONSTRAINT site_settings_theme_check CHECK (theme IN ('classic','aura','onyx','sellearn','halftone','prime'));
ALTER TABLE site_settings ADD COLUMN IF NOT EXISTS admin_discord_webhook_enc bytea;

INSERT INTO site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS site_pages (
  page_key text PRIMARY KEY,
  title text NOT NULL,
  slug text,
  is_system boolean NOT NULL DEFAULT false,
  draft_tree jsonb NOT NULL,
  published_tree jsonb NOT NULL,
  updated_by uuid REFERENCES admin_users,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discord_webhook_presets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  webhook_enc bytea NOT NULL,
  webhook_masked text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discord_post_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_label text,
  title text NOT NULL,
  color text NOT NULL DEFAULT '#e50914',
  sender_name text NOT NULL DEFAULT 'Kami Games Keys',
  description text NOT NULL,
  thumbnail_url text,
  banner_url text,
  buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discord_ticket_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  application_id text NOT NULL DEFAULT '',
  guild_id text NOT NULL DEFAULT '',
  public_key text NOT NULL DEFAULT '',
  bot_token_enc bytea,
  bot_token_masked text,
  support_category_id text,
  purchase_category_id text,
  log_channel_id text,
  notify_channel_id text,
  staff_role_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  max_open_per_user integer NOT NULL DEFAULT 1,
  channel_name_format text NOT NULL DEFAULT '{prefix}-{number}-{username}',
  auto_dm_transcript boolean NOT NULL DEFAULT true,
  next_ticket_number integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discord_ticket_panels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  panel_type text NOT NULL DEFAULT 'support',
  target_channel_id text,
  target_webhook_masked text,
  sent_message_id text,
  sender_name text NOT NULL DEFAULT 'Kami Games Keys',
  accent_color text NOT NULL DEFAULT '#6c5ce7',
  title text NOT NULL DEFAULT '',
  banner_url text,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  button_label text NOT NULL DEFAULT 'Support',
  button_emoji text NOT NULL DEFAULT '🎟️',
  button_style integer NOT NULL DEFAULT 1,
  extra_buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
  link_buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
  modal_title text NOT NULL DEFAULT 'Open a ticket',
  field1_label text NOT NULL DEFAULT 'Order / Key / Product (optional)',
  field1_placeholder text,
  field1_required boolean NOT NULL DEFAULT false,
  field2_label text NOT NULL DEFAULT 'How can we help?',
  field2_placeholder text,
  field2_required boolean NOT NULL DEFAULT true,
  topics jsonb NOT NULL DEFAULT '[]'::jsonb,
  welcome_title text NOT NULL DEFAULT 'Ticket Opened',
  welcome_description text NOT NULL DEFAULT 'Staff will be with you shortly, please enter the details.',
  category_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discord_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number integer NOT NULL,
  panel_id uuid REFERENCES discord_ticket_panels(id) ON DELETE SET NULL,
  panel_type text NOT NULL DEFAULT 'support',
  guild_id text NOT NULL,
  channel_id text UNIQUE NOT NULL,
  welcome_message_id text,
  creator_discord_id text NOT NULL,
  creator_username text NOT NULL,
  topic text,
  field1_value text,
  field2_value text,
  added_member_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  claimed_by_id text,
  claimed_by_name text,
  status text NOT NULL DEFAULT 'open',
  closed_by_id text,
  closed_by_name text,
  transcript_html text,
  message_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

CREATE TABLE IF NOT EXISTS giveaways (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  prize_type text NOT NULL DEFAULT 'product' CHECK (prize_type IN ('product', 'custom')),
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  custom_prize text,
  winner_count integer NOT NULL DEFAULT 1 CHECK (winner_count >= 1 AND winner_count <= 25),
  target_mode text NOT NULL DEFAULT 'both' CHECK (target_mode IN ('both', 'discord', 'website')),
  accent_color text NOT NULL DEFAULT '#38e58c',
  banner_url text,
  require_discord_member boolean NOT NULL DEFAULT false,
  required_role_id text,
  bonus_role_id text,
  bonus_multiplier integer NOT NULL DEFAULT 2 CHECK (bonus_multiplier >= 1 AND bonus_multiplier <= 10),
  min_redeems integer NOT NULL DEFAULT 0,
  auto_deliver_keys boolean NOT NULL DEFAULT true,
  discord_channel_id text,
  discord_message_id text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled')),
  ends_at timestamptz NOT NULL,
  ended_at timestamptz,
  created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS giveaway_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  giveaway_id uuid NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  discord_id text,
  display_name text NOT NULL,
  source text NOT NULL DEFAULT 'website' CHECK (source IN ('website', 'discord')),
  weight integer NOT NULL DEFAULT 1 CHECK (weight >= 1 AND weight <= 10),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS giveaway_entries_gw_user_uniq
  ON giveaway_entries (giveaway_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS giveaway_entries_gw_discord_uniq
  ON giveaway_entries (giveaway_id, discord_id) WHERE discord_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS giveaway_winners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  giveaway_id uuid NOT NULL REFERENCES giveaways(id) ON DELETE CASCADE,
  entry_id uuid REFERENCES giveaway_entries(id) ON DELETE SET NULL,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  discord_id text,
  display_name text NOT NULL,
  won_key_code text,
  dm_delivered boolean NOT NULL DEFAULT false,
  rerolled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discord_purge_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cron_secret text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS discord_purge_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id text NOT NULL,
  channel_name text NOT NULL DEFAULT '',
  mode text NOT NULL DEFAULT 'clone' CHECK (mode IN ('clone', 'bulk')),
  interval_minutes int NOT NULL DEFAULT 60 CHECK (interval_minutes >= 5 AND interval_minutes <= 10080),
  title text NOT NULL DEFAULT 'Automatic Purge',
  description text NOT NULL DEFAULT 'Kami Games Keys cleans chatting channels every hour to maintain a clean environment.',
  accent_color text NOT NULL DEFAULT '#E50914',
  thumbnail_url text,
  enabled boolean NOT NULL DEFAULT true,
  last_purged_at timestamptz,
  next_purge_at timestamptz,
  last_deleted_count int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS discord_purge_rules_due_idx ON discord_purge_rules (enabled, next_purge_at);
