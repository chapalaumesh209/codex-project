CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='onboardflow_tenant') THEN CREATE ROLE onboardflow_tenant NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$;
GRANT onboardflow_tenant TO CURRENT_USER;

CREATE TABLE organizations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, email_domain text NOT NULL,
 address text NOT NULL DEFAULT '', currency text NOT NULL DEFAULT 'INR', settings jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, full_name text NOT NULL,
 password_hash text, supabase_user_id uuid UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE organization_members (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), user_id uuid NOT NULL REFERENCES users(id),
 role text NOT NULL CHECK(role IN ('owner','hr','it','finance','procurement','reviewer')), active boolean NOT NULL DEFAULT true, UNIQUE(organization_id,user_id)
);
CREATE TABLE sessions (token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), organization_id uuid NOT NULL REFERENCES organizations(id), expires_at timestamptz NOT NULL, revoked_at timestamptz);
CREATE TABLE api_tokens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token_hash text UNIQUE NOT NULL, user_id uuid NOT NULL REFERENCES users(id), organization_id uuid NOT NULL REFERENCES organizations(id), label text NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE rate_limits (key text PRIMARY KEY, count integer NOT NULL, resets_at timestamptz NOT NULL);
CREATE TABLE oauth_clients (id text PRIMARY KEY, name text NOT NULL, redirect_uris jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE oauth_codes (code_hash text PRIMARY KEY, client_id text NOT NULL REFERENCES oauth_clients(id), user_id uuid NOT NULL REFERENCES users(id), organization_id uuid NOT NULL REFERENCES organizations(id), redirect_uri text NOT NULL, challenge text NOT NULL, resource text NOT NULL, expires_at timestamptz NOT NULL, consumed_at timestamptz);
CREATE TABLE oauth_tokens (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), access_hash text UNIQUE NOT NULL, refresh_hash text UNIQUE NOT NULL, client_id text NOT NULL REFERENCES oauth_clients(id), user_id uuid NOT NULL REFERENCES users(id), organization_id uuid NOT NULL REFERENCES organizations(id), resource text NOT NULL, expires_at timestamptz NOT NULL, refresh_expires_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE departments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), name text NOT NULL, UNIQUE(organization_id,id), UNIQUE(organization_id,name));
CREATE TABLE managers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), department_id uuid NOT NULL, full_name text NOT NULL, title text NOT NULL, active boolean NOT NULL DEFAULT true, UNIQUE(organization_id,id), FOREIGN KEY(organization_id,department_id) REFERENCES departments(organization_id,id));
CREATE TABLE organization_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), entity_type text NOT NULL CHECK(entity_type IN ('employee','vendor')), name text NOT NULL,
 version integer NOT NULL DEFAULT 1, configuration jsonb NOT NULL, active boolean NOT NULL DEFAULT true, UNIQUE(organization_id,id), UNIQUE(organization_id,entity_type,name)
);
CREATE TABLE document_templates (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), kind text NOT NULL, title text NOT NULL, body text NOT NULL, version integer NOT NULL DEFAULT 1, active boolean NOT NULL DEFAULT true, UNIQUE(organization_id,kind));
CREATE TABLE entities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), type text NOT NULL CHECK(type IN ('employee','vendor')), code text NOT NULL, name text NOT NULL,
 policy_id uuid NOT NULL, profile jsonb NOT NULL, protected_data text, duplicate_keys text[] NOT NULL DEFAULT '{}', revision integer NOT NULL DEFAULT 1,
 status text NOT NULL DEFAULT 'onboarding', source text NOT NULL CHECK(source IN ('web','mcp','seed','portal')), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,id), UNIQUE(organization_id,code), FOREIGN KEY(organization_id,policy_id) REFERENCES organization_policies(organization_id,id)
);
CREATE TABLE entity_identifiers (organization_id uuid NOT NULL REFERENCES organizations(id), entity_id uuid NOT NULL, kind text NOT NULL, value_hash text NOT NULL, PRIMARY KEY(organization_id,kind,value_hash), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id));
CREATE TABLE onboarding_workflows (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), entity_id uuid NOT NULL, entity_type text NOT NULL,
 policy_version integer NOT NULL, policy_snapshot jsonb NOT NULL, template_version integer NOT NULL DEFAULT 1,
 status text NOT NULL DEFAULT 'draft', setup_status text NOT NULL DEFAULT 'queued', progress integer NOT NULL DEFAULT 0,
 idempotency_key text NOT NULL, request_hash text NOT NULL, source text NOT NULL, revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, completed_at timestamptz,
 UNIQUE(organization_id,id), UNIQUE(organization_id,entity_id), UNIQUE(organization_id,idempotency_key), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id)
);
CREATE TABLE workflow_steps (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), workflow_id uuid NOT NULL, operation text NOT NULL, position integer NOT NULL, dependencies text[] NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','failed','blocked','skipped','not_applicable')),
 attempt_count integer NOT NULL DEFAULT 0, idempotency_key text NOT NULL, input_reference jsonb NOT NULL DEFAULT '{}', output_reference jsonb, error_message text, started_at timestamptz, completed_at timestamptz,
 UNIQUE(workflow_id,operation), UNIQUE(organization_id,idempotency_key), FOREIGN KEY(organization_id,workflow_id) REFERENCES onboarding_workflows(organization_id,id)
);
CREATE TABLE execution_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), workflow_id uuid NOT NULL, operation text NOT NULL, status text NOT NULL, message text NOT NULL, result jsonb, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(organization_id,workflow_id) REFERENCES onboarding_workflows(organization_id,id));
CREATE TABLE assets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), code text NOT NULL, name text NOT NULL, serial_number text NOT NULL, category text NOT NULL, specifications jsonb NOT NULL, location text NOT NULL, condition text NOT NULL DEFAULT 'good', status text NOT NULL CHECK(status IN ('available','reserved','assigned','maintenance')), UNIQUE(organization_id,id), UNIQUE(organization_id,code), UNIQUE(organization_id,serial_number));
CREATE TABLE asset_assignments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), asset_id uuid NOT NULL, employee_id uuid NOT NULL, status text NOT NULL CHECK(status IN ('reserved','assigned','released')), assigned_at timestamptz NOT NULL DEFAULT now(), released_at timestamptz, FOREIGN KEY(organization_id,asset_id) REFERENCES assets(organization_id,id), FOREIGN KEY(organization_id,employee_id) REFERENCES entities(organization_id,id));
CREATE UNIQUE INDEX asset_one_active_reservation ON asset_assignments(asset_id) WHERE status <> 'released';
CREATE UNIQUE INDEX employee_one_active_asset ON asset_assignments(employee_id) WHERE status <> 'released';
CREATE TABLE internal_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), employee_id uuid NOT NULL, identifier text NOT NULL, activation_status text NOT NULL DEFAULT 'invited', UNIQUE(organization_id,employee_id), UNIQUE(organization_id,identifier), FOREIGN KEY(organization_id,employee_id) REFERENCES entities(organization_id,id));
CREATE TABLE applications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), name text NOT NULL, slug text NOT NULL, enabled boolean NOT NULL DEFAULT true, UNIQUE(organization_id,id), UNIQUE(organization_id,slug));
CREATE TABLE access_grants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), employee_id uuid NOT NULL, application_id uuid NOT NULL, permission_role text NOT NULL CHECK(permission_role IN ('member','read')), status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')), granted_at timestamptz NOT NULL DEFAULT now(), UNIQUE(employee_id,application_id), FOREIGN KEY(organization_id,employee_id) REFERENCES entities(organization_id,id), FOREIGN KEY(organization_id,application_id) REFERENCES applications(organization_id,id));
CREATE TABLE payroll_profiles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), employee_id uuid NOT NULL, annual_ctc_minor bigint NOT NULL CHECK(annual_ctc_minor > 0), currency text NOT NULL, components jsonb, effective_date date NOT NULL, setup_status text NOT NULL DEFAULT 'breakdown_incomplete', UNIQUE(organization_id,employee_id), FOREIGN KEY(organization_id,employee_id) REFERENCES entities(organization_id,id));
CREATE TABLE calendar_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), entity_id uuid NOT NULL, title text NOT NULL, resource text NOT NULL, start_time timestamptz NOT NULL, end_time timestamptz NOT NULL, status text NOT NULL DEFAULT 'scheduled', materials text NOT NULL, UNIQUE(organization_id,entity_id), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id), CHECK(end_time > start_time));
CREATE TABLE documents (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), entity_id uuid NOT NULL, kind text NOT NULL, title text NOT NULL, filename text NOT NULL, mime_type text NOT NULL, bytes bytea NOT NULL, sha256 text NOT NULL, version integer NOT NULL DEFAULT 1, origin text NOT NULL CHECK(origin IN ('generated','uploaded')), template_version integer, entity_revision integer NOT NULL, status text NOT NULL DEFAULT 'pending_acceptance', requires_acceptance boolean NOT NULL DEFAULT false, accepted_at timestamptz, accepted_by text, extracted_fields jsonb, source_metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(organization_id,id), UNIQUE(entity_id,kind,version), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id));
CREATE TABLE extracted_evidence (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), entity_id uuid NOT NULL, document_id uuid, fields jsonb NOT NULL, sources jsonb NOT NULL, notes text NOT NULL DEFAULT '', conflicts jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id), FOREIGN KEY(organization_id,document_id) REFERENCES documents(organization_id,id));
CREATE TABLE notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), entity_id uuid NOT NULL, subject text NOT NULL, message text NOT NULL, channel text NOT NULL DEFAULT 'internal', delivery_status text NOT NULL DEFAULT 'recorded', revision integer NOT NULL, read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(entity_id,revision,subject), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id));
CREATE TABLE portal_invitations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), entity_id uuid NOT NULL, token_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL, revoked_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id));
CREATE TABLE approvals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), entity_id uuid NOT NULL, kind text NOT NULL, status text NOT NULL CHECK(status IN ('approved','rejected','pending')), approved_by uuid REFERENCES users(id), evidence text, entity_revision integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(entity_id,kind,entity_revision), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id));
CREATE TABLE audit_logs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), actor_id text NOT NULL, actor_type text NOT NULL, action text NOT NULL, entity_id uuid, metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(organization_id,entity_id) REFERENCES entities(organization_id,id));

CREATE INDEX entities_org_type ON entities(organization_id,type,created_at DESC);
CREATE INDEX workflows_org_status ON onboarding_workflows(organization_id,status);
CREATE INDEX events_workflow ON execution_events(workflow_id,created_at DESC);
CREATE INDEX documents_entity ON documents(entity_id,kind,version DESC);
CREATE INDEX audit_org_time ON audit_logs(organization_id,created_at DESC);
CREATE INDEX assets_available ON assets(organization_id,category,location,code) WHERE status='available';
CREATE INDEX invitations_hash ON portal_invitations(token_hash) WHERE revoked_at IS NULL;

-- Every business transaction uses a role that CANNOT bypass RLS, including when
-- the connection URL belongs to a migration owner. Tenant scope is server-derived.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['departments','managers','organization_policies','document_templates','entities','entity_identifiers','onboarding_workflows','workflow_steps','execution_events','assets','asset_assignments','internal_accounts','applications','access_grants','payroll_profiles','calendar_events','documents','extracted_evidence','notifications','portal_invitations','approvals','audit_logs'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant_isolation ON %I TO onboardflow_tenant USING (organization_id = nullif(current_setting(''app.organization_id'',true),'''')::uuid) WITH CHECK (organization_id = nullif(current_setting(''app.organization_id'',true),'''')::uuid)',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO onboardflow_tenant',t);
 END LOOP;
END $$;
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_isolation ON organizations TO onboardflow_tenant USING(id=nullif(current_setting('app.organization_id',true),'')::uuid) WITH CHECK(id=nullif(current_setting('app.organization_id',true),'')::uuid);
GRANT SELECT,UPDATE ON organizations TO onboardflow_tenant;
GRANT SELECT(id,email,full_name) ON users TO onboardflow_tenant;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
