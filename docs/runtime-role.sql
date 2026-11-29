-- Example for psql, executed by the database administrator after migrations.
-- Supply runtime_password through a secure psql variable/prompt, never commit it.
-- Existing accounts require an administrator to adapt CREATE ROLE accordingly.
CREATE ROLE onboardflow_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'runtime_password';
GRANT CONNECT ON DATABASE onboardflow TO onboardflow_app;
GRANT USAGE ON SCHEMA public TO onboardflow_app;
GRANT onboardflow_tenant TO onboardflow_app;
GRANT onboardflow_registration TO onboardflow_app;
GRANT SELECT,INSERT,UPDATE,DELETE ON users,organization_members,sessions,api_tokens,rate_limits,oauth_clients,oauth_codes,oauth_tokens TO onboardflow_app;
-- Portal discovery uses a high-entropy hash policy; all subsequent business
-- access explicitly switches to onboardflow_tenant and forced organization RLS.
GRANT SELECT ON portal_invitations TO onboardflow_app;
