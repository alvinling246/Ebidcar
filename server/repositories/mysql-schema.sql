CREATE TABLE IF NOT EXISTS marketplace_state (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  payload JSON NOT NULL,
  CONSTRAINT marketplace_singleton CHECK (id = 1),
  CONSTRAINT marketplace_object CHECK (JSON_TYPE(payload) = 'OBJECT')
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
