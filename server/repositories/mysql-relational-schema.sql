-- Schema for an isolated MySQL 8.4 migration trial.
-- The manifest is also the lock row for serializing staging imports.
CREATE TABLE IF NOT EXISTS migration_manifest (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  state_version SMALLINT UNSIGNED NULL,
  revision BIGINT UNSIGNED NULL,
  import_fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  extras JSON NULL,
  CONSTRAINT trial_manifest_singleton CHECK (id = 1),
  CONSTRAINT trial_manifest_extras_object CHECK (JSON_TYPE(extras) = 'OBJECT')
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_bin;

INSERT INTO migration_manifest (id) VALUES (1) ON DUPLICATE KEY UPDATE id = id;

-- Keep the source shape of optional fields while exposing typed lookup columns.
CREATE TABLE IF NOT EXISTS accounts (
  id VARCHAR(191) NOT NULL PRIMARY KEY,
  position INT UNSIGNED NOT NULL,
  payload JSON NOT NULL,
  email VARCHAR(254) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.email')) VIRTUAL,
  role VARCHAR(32) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.role')) VIRTUAL,
  UNIQUE KEY accounts_email (email),
  KEY accounts_position (position),
  CONSTRAINT trial_accounts_object CHECK (JSON_TYPE(payload) = 'OBJECT')
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_bin;

-- Seller and buyer references may be legacy IDs with no registered account.
CREATE TABLE IF NOT EXISTS listings (
  id VARCHAR(191) NOT NULL PRIMARY KEY,
  position INT UNSIGNED NOT NULL,
  payload JSON NOT NULL,
  owner_ref VARCHAR(191) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.managedBy')) VIRTUAL,
  brand VARCHAR(100) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.brand')) VIRTUAL,
  model VARCHAR(100) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.model')) VIRTUAL,
  model_year SMALLINT UNSIGNED GENERATED ALWAYS AS (JSON_VALUE(payload, '$.year' RETURNING UNSIGNED)) VIRTUAL,
  status VARCHAR(32) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.status')) VIRTUAL,
  asking_price DECIMAL(20, 2) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.price' RETURNING DECIMAL(20, 2))) VIRTUAL,
  KEY listings_position (position),
  KEY listings_owner (owner_ref),
  KEY listings_model (brand, model, model_year),
  CONSTRAINT trial_listings_object CHECK (JSON_TYPE(payload) = 'OBJECT')
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS photos (
  id VARCHAR(191) NOT NULL PRIMARY KEY,
  position INT UNSIGNED NOT NULL,
  payload JSON NOT NULL,
  filename VARCHAR(255) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.filename')) VIRTUAL,
  url VARCHAR(255) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.url')) VIRTUAL,
  owner_ref VARCHAR(191) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.ownerId')) VIRTUAL,
  byte_length BIGINT UNSIGNED GENERATED ALWAYS AS (JSON_VALUE(payload, '$.bytes' RETURNING UNSIGNED)) VIRTUAL,
  UNIQUE KEY photos_url (url),
  KEY photos_position (position),
  CONSTRAINT trial_photos_object CHECK (JSON_TYPE(payload) = 'OBJECT')
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_bin;

-- Position zero is the cover. Sample keys have no uploaded-photo row.
CREATE TABLE IF NOT EXISTS listing_photos (
  listing_id VARCHAR(191) NOT NULL,
  position INT UNSIGNED NOT NULL,
  photo_id VARCHAR(191) NULL,
  photo_ref VARCHAR(255) NOT NULL,
  PRIMARY KEY (listing_id, position),
  KEY listing_photos_photo (photo_id),
  CONSTRAINT trial_listing_photo_listing FOREIGN KEY (listing_id) REFERENCES listings (id),
  CONSTRAINT trial_listing_photo_photo FOREIGN KEY (photo_id) REFERENCES photos (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS auctions (
  listing_id VARCHAR(191) NOT NULL PRIMARY KEY,
  position INT UNSIGNED NOT NULL,
  payload JSON NOT NULL,
  status VARCHAR(32) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.status')) VIRTUAL,
  ends_at BIGINT UNSIGNED GENERATED ALWAYS AS (JSON_VALUE(payload, '$.endsAt' RETURNING UNSIGNED)) VIRTUAL,
  reserve_price DECIMAL(20, 2) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.reserve' RETURNING DECIMAL(20, 2))) VIRTUAL,
  KEY auctions_position (position),
  KEY auctions_deadline (status, ends_at),
  CONSTRAINT trial_auctions_object CHECK (JSON_TYPE(payload) = 'OBJECT'),
  CONSTRAINT trial_auction_listing FOREIGN KEY (listing_id) REFERENCES listings (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_bin;

CREATE TABLE IF NOT EXISTS bids (
  listing_id VARCHAR(191) NOT NULL,
  position INT UNSIGNED NOT NULL,
  id VARCHAR(191) NOT NULL,
  payload JSON NOT NULL,
  bidder_ref VARCHAR(191) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.who')) VIRTUAL,
  kind VARCHAR(32) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.kind')) VIRTUAL,
  amount DECIMAL(20, 2) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.amount' RETURNING DECIMAL(20, 2))) VIRTUAL,
  placed_at BIGINT UNSIGNED GENERATED ALWAYS AS (JSON_VALUE(payload, '$.at' RETURNING UNSIGNED)) VIRTUAL,
  PRIMARY KEY (listing_id, id),
  KEY bids_position (listing_id, position),
  CONSTRAINT trial_bids_object CHECK (JSON_TYPE(payload) = 'OBJECT'),
  CONSTRAINT trial_bid_auction FOREIGN KEY (listing_id) REFERENCES auctions (listing_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_bin;

-- Retain archived orders after their listings are deleted.
CREATE TABLE IF NOT EXISTS orders (
  id VARCHAR(191) NOT NULL,
  listing_id VARCHAR(191) NOT NULL,
  archived TINYINT UNSIGNED NOT NULL,
  position INT UNSIGNED NOT NULL,
  payload JSON NOT NULL,
  buyer_ref VARCHAR(191) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.buyer')) VIRTUAL,
  kind VARCHAR(32) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.kind')) VIRTUAL,
  status VARCHAR(32) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.status')) VIRTUAL,
  amount DECIMAL(20, 2) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.amount' RETURNING DECIMAL(20, 2))) VIRTUAL,
  deposit DECIMAL(20, 2) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.deposit' RETURNING DECIMAL(20, 2))) VIRTUAL,
  due_at BIGINT UNSIGNED GENERATED ALWAYS AS (JSON_VALUE(payload, '$.dueAt' RETURNING UNSIGNED)) VIRTUAL,
  refund_amount DECIMAL(20, 2) GENERATED ALWAYS AS (JSON_VALUE(payload, '$.refund.amount' RETURNING DECIMAL(20, 2))) VIRTUAL,
  active_listing_id VARCHAR(191) GENERATED ALWAYS AS (IF(archived = 0, listing_id, NULL)) STORED,
  PRIMARY KEY (archived, id),
  UNIQUE KEY orders_active_listing (active_listing_id),
  KEY orders_position (archived, position),
  KEY orders_listing (listing_id),
  KEY orders_buyer (buyer_ref),
  CONSTRAINT trial_order_live_listing FOREIGN KEY (active_listing_id) REFERENCES listings (id),
  CONSTRAINT trial_orders_archived CHECK (archived IN (0, 1)),
  CONSTRAINT trial_orders_object CHECK (JSON_TYPE(payload) = 'OBJECT')
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_bin;
