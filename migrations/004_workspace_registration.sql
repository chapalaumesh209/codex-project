-- Server-only role for creating a workspace without bypassing forced RLS.
-- No browser/PostgREST role receives this capability.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='onboardflow_registration') THEN
  CREATE ROLE onboardflow_registration NOLOGIN NOSUPERUSER NOBYPASSRLS;
 END IF;
END $$;
GRANT onboardflow_registration TO CURRENT_USER;
GRANT USAGE ON SCHEMA public TO onboardflow_registration;
GRANT INSERT ON organizations TO onboardflow_registration;
CREATE POLICY workspace_registration ON organizations FOR INSERT
 TO onboardflow_registration WITH CHECK (true);
