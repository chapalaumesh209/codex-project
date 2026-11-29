import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { createOnboardingServer, createOnboardFlowClient } from './server.mjs';

const secret = 'synthetic-webhook-secret-only-for-tests';
const timestamp = '1796000000';
const joined = {
  type: 'employee.joined',
  employee_id: 'synthetic-123',
  employee: {
    full_name: 'Synthetic Joiner',
    designation: 'Software Engineer',
    joining_date: '2026-11-29',
    location: 'Remote',
    annual_ctc_minor: 120000000,
    compensation_approval_reference: 'synthetic-only',
    personal_email: 'joiner@example.invalid',
    phone: '+12025550100',
  },
};

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return 'http://127.0.0.1:' + server.address().port;
}

test('signed joined events provision by policy and replay with the same idempotency key', async t => {
  const calls = [];
  let failFirstResponse = true;
  const fakeMcp = createServer(async (request, response) => {
    assert.equal(request.headers.authorization, 'Bearer synthetic-token');
    if (request.method === 'GET') return response.writeHead(405).end();
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const message = JSON.parse(Buffer.concat(chunks));
    if (message.id === undefined) return response.writeHead(202).end();

    let result;
    if (message.method === 'initialize') {
      result = {
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'synthetic-onboardflow', version: '1.0.0' },
      };
    } else {
      assert.equal(message.method, 'tools/call');
      const { name, arguments: input } = message.params;
      calls.push({ name, input });
      if (name === 'get_onboarding_policy') {
        result = { content: [], structuredContent: { result: {
          policy: { active: input.name === 'Software Engineer' },
        } } };
      } else {
        assert.equal(name, 'onboard_employee');
        if (failFirstResponse) {
          failFirstResponse = false;
          return response.writeHead(503).end();
        }
        result = { content: [], structuredContent: { result: {
          workflow: { id: 'workflow-123' },
          portal_url: 'https://example.invalid/secret',
        } } };
      }
    }
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }));
  });

  const mcp = new URL(await listen(t, fakeMcp));
  const onboard = createOnboardFlowClient({ url: mcp, token: 'synthetic-token' });
  const server = await listen(t, createOnboardingServer({ secret, onboard, now: () => Number(timestamp) * 1000 }));
  async function send(event, { signedAt = timestamp, sign = true } = {}) {
    const body = JSON.stringify(event);
    const signature = createHmac('sha256', secret).update(signedAt + '.' + body).digest('hex');
    const response = await fetch(server + '/webhooks/hr', {
      method: 'POST',
      headers: { 'x-hr-timestamp': signedAt, 'x-hr-signature': sign ? 'sha256=' + signature : 'invalid' },
      body,
    });
    return [response.status, await response.json()];
  }

  assert.equal((await send(joined, { sign: false }))[0], 401);
  assert.equal((await send(joined, { signedAt: String(Number(timestamp) - 301) }))[0], 401);
  assert.deepEqual(await send({ type: 'offer.accepted' }), [200, { status: 'ignored' }]);
  assert.deepEqual(await send({ ...joined, employee: { ...joined.employee, joining_date: '2026-02-30' } }),
    [422, { error: 'needs_hr_review', fields: ['joining_date'] }]);
  assert.equal(calls.length, 0);
  assert.deepEqual(await send({ ...joined, employee: { ...joined.employee, designation: 'Unknown' } }),
    [422, { error: 'needs_hr_review', fields: ['designation'] }]);
  assert.equal(calls.length, 1);
  assert.deepEqual(await send(joined), [502, { error: 'onboardflow_request_failed' }]);
  assert.deepEqual(await send(joined), [200, { status: 'recorded', workflow_id: 'workflow-123' }]);
  const provisions = calls.filter(call => call.name === 'onboard_employee');
  assert.equal(provisions.length, 2);
  assert.deepEqual(provisions[0].input, provisions[1].input);
  assert.match(provisions[0].input.idempotency_key, /^hr-joined:[a-f0-9]{64}$/);
});
