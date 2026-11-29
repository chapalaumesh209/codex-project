-- Supabase installations may have default grants to API roles. This application
-- uses server-side PostgreSQL access, so these roles get no direct table access.
DO $$ DECLARE role_name text; BEGIN
 FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
   EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I',role_name);
  END IF;
 END LOOP;
END $$;
-- Private authentication tables have no browser or tenant-role grants.
REVOKE ALL ON users,organization_members,sessions,api_tokens,rate_limits,oauth_clients,oauth_codes,oauth_tokens FROM onboardflow_tenant;
-- There is no business operation requiring the tenant role to read global users.
