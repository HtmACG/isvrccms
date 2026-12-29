-- Apply once to the phase-one schema after checking normalized email uniqueness.
UPDATE users SET email=NULLIF(LOWER(TRIM(email)), '') WHERE email IS NOT NULL;
ALTER TABLE users ADD COLUMN creator_source VARCHAR(16) DEFAULT NULL,
  ADD UNIQUE KEY uk_users_email (email);
ALTER TABLE contents ADD COLUMN revision INT UNSIGNED NOT NULL DEFAULT 1,
  ADD COLUMN review_reason VARCHAR(200) DEFAULT NULL,
  ADD COLUMN review_required TINYINT NOT NULL DEFAULT 0,
  ADD KEY idx_due (status,deleted_at,scheduled_at,id);
UPDATE contents SET status='pending',review_required=1,revision=revision+1 WHERE status='scheduled';
