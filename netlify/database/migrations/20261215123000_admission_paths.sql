CREATE TABLE ops_admissions (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL,
  type text NOT NULL CHECK (type IN ('event','apparel','designer')),
  data jsonb NOT NULL,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','needs_info','reviewed')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  review_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, type)
);
CREATE INDEX ops_admissions_by_type ON ops_admissions(type,id);
