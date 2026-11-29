CREATE TABLE joiner_account_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  employee_id uuid NOT NULL,
  confirmed_by text NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  experience text NOT NULL CHECK (experience IN ('entry_level', 'experienced')),
  corporate_email text NOT NULL,
  github_login text NOT NULL,
  policy jsonb NOT NULL,
  status jsonb NOT NULL DEFAULT '{}',
  dispatch_until timestamptz,
  dispatch_finished boolean NOT NULL DEFAULT false,
  job_key text,
  UNIQUE(organization_id, employee_id),
  UNIQUE(organization_id, corporate_email),
  FOREIGN KEY(organization_id, employee_id) REFERENCES entities(organization_id,id)
);

ALTER TABLE joiner_account_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE joiner_account_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON joiner_account_runs TO onboardflow_tenant
  USING (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK (organization_id = nullif(current_setting('app.organization_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE ON joiner_account_runs TO onboardflow_tenant;

-- This application uses a server-side PostgreSQL login. Supabase projects
-- with legacy default grants should not expose these tables through PostgREST.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON joiner_account_runs FROM %I', api_role);
      IF to_regclass('public.schema_migrations') IS NOT NULL THEN
        EXECUTE format('REVOKE ALL ON schema_migrations FROM %I', api_role);
      END IF;
    END IF;
  END LOOP;
END $$;
