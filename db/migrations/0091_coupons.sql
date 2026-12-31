-- Additive only. Amounts are whole INR, dates are UTC epoch seconds.
CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY NOT NULL CHECK(length(code) BETWEEN 4 AND 32 AND code NOT GLOB '*[^A-Z0-9_-]*'),
  kind TEXT NOT NULL CHECK(kind IN ('percent','fixed','shipping')),
  value INTEGER NOT NULL CHECK(
    (kind='percent' AND value BETWEEN 1 AND 99) OR
    (kind='fixed' AND value BETWEEN 1 AND 1000000) OR
    (kind='shipping' AND value=0)),
  minimum INTEGER NOT NULL CHECK(minimum BETWEEN 0 AND 10000000),
  cap INTEGER NOT NULL CHECK(cap BETWEEN 0 AND 1000000 AND (kind='percent' OR cap=0)),
  max_uses INTEGER NOT NULL CHECK(max_uses BETWEEN 1 AND 100000),
  starts_at INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at INTEGER NOT NULL CHECK(expires_at>starts_at),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  updated_by TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1
) STRICT;

CREATE TABLE IF NOT EXISTS coupon_events (
  code TEXT NOT NULL REFERENCES coupons(code),
  revision INTEGER NOT NULL,
  enabled INTEGER NOT NULL,
  actor TEXT NOT NULL,
  recorded_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(code, revision)
) STRICT;
CREATE TRIGGER IF NOT EXISTS coupon_created AFTER INSERT ON coupons
BEGIN
  INSERT INTO coupon_events(code,revision,enabled,actor) VALUES(NEW.code,NEW.revision,NEW.enabled,NEW.updated_by);
END;
CREATE TRIGGER IF NOT EXISTS coupon_changed AFTER UPDATE ON coupons
BEGIN
  INSERT INTO coupon_events(code,revision,enabled,actor) VALUES(NEW.code,NEW.revision,NEW.enabled,NEW.updated_by);
END;

-- Preserve usage even when an order is cancelled or removed.
CREATE TABLE IF NOT EXISTS coupon_redemptions (
  order_id TEXT PRIMARY KEY NOT NULL,
  code TEXT NOT NULL REFERENCES coupons(code),
  savings REAL NOT NULL CHECK(savings>0),
  redeemed_at INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE INDEX IF NOT EXISTS coupon_usage ON coupon_redemptions(code);

-- Runs inside the same D1 batch as the order and stock updates.
CREATE TRIGGER IF NOT EXISTS enforce_coupon_limit BEFORE INSERT ON coupon_redemptions
WHEN NOT EXISTS (
  SELECT 1 FROM coupons WHERE code=NEW.code AND enabled=1
    AND starts_at<=unixepoch() AND expires_at>unixepoch()
    AND (SELECT COUNT(*) FROM coupon_redemptions WHERE code=NEW.code)<max_uses
)
BEGIN
  SELECT RAISE(ABORT,'coupon unavailable');
END;
