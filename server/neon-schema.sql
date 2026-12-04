-- Preserve JSON text ordering: existing event baseKeys hash serialized snapshots.
-- Each row is a complete, transactionally consistent dashboard state.
CREATE TABLE IF NOT EXISTS public.pikmin_dashboard_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  snapshots_text text NOT NULL CHECK (jsonb_typeof(snapshots_text::jsonb) = 'object' AND jsonb_typeof(snapshots_text::jsonb -> 'snapshots') = 'array'),
  operations_text text NOT NULL CHECK (jsonb_typeof(operations_text::jsonb) = 'object' AND jsonb_typeof(operations_text::jsonb -> 'events') = 'array'),
  revision bigint NOT NULL CHECK (revision >= 0 AND revision = jsonb_array_length(operations_text::jsonb -> 'events')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON TABLE public.pikmin_dashboard_state FROM PUBLIC;
