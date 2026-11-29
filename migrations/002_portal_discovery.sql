-- High-entropy token lookup is permitted only for the presented hash. It does
-- not grant access to documents or any other business table.
CREATE POLICY portal_token_discovery ON portal_invitations FOR SELECT
 USING(token_hash = nullif(current_setting('app.portal_token_hash',true),''));
