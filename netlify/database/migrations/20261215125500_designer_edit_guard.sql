ALTER TABLE ops_admissions
  ADD COLUMN edit_code_digest bytea CHECK (octet_length(edit_code_digest) = 32),
  ADD COLUMN edit_failures integer NOT NULL DEFAULT 0 CHECK (edit_failures BETWEEN 0 AND 5),
  ADD COLUMN edit_locked_until timestamptz;

-- Only use an existing number if the first submission is still the authoritative source.
WITH originals AS (
  SELECT a.id, regexp_replace(regexp_replace(a.data->>'contact', '[[:space:]().-]', '', 'g'), '^\+82(0)?', '0') AS phone
  FROM ops_admissions a
  WHERE a.type='designer' AND (a.revision=1 OR 1 = (
    SELECT count(*) FROM ops_audit x WHERE x.entity_id=a.id AND x.action='admission.submitted'
  ))
)
UPDATE ops_admissions a
SET edit_code_digest=sha256(convert_to(a.id::text || ':' || right(originals.phone, 4), 'UTF8'))
FROM originals WHERE a.id=originals.id AND originals.phone ~ '^010[0-9]{8}$';
