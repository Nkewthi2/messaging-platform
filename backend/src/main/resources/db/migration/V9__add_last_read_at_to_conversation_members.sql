ALTER TABLE conversation_members
ADD COLUMN IF NOT EXISTS last_read_at TIMESTAMPTZ DEFAULT NOW();

UPDATE conversation_members
SET last_read_at = NOW()
WHERE last_read_at IS NULL;
