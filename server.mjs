import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const maxBodyBytes = 32_768;
const requiredFields = [
  'full_name', 'designation', 'joining_date', 'location',
  'compensation_approval_reference', 'personal_email', 'phone',
];
const optionalFields = ['department', 'employment_type', 'reporting_manager'];

function verifySignature(headers, body, secret, now) {
  const timestamp = headers['x-hr-timestamp'];
  const signature = headers['x-hr-signature'];
  if (!/^\d{10}$/.test(timestamp) || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  if (Math.abs(now() / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(timestamp + '.').update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}

function validate(event) {
  const employee = event?.employee;
  const missing = requiredFields.filter(field =>
    typeof employee?.[field] !== 'string' || !employee[field].trim()
  );
  if (typeof event?.employee_id !== 'string' || !event.employee_id.trim()) missing.push('employee_id');
  if (!Number.isSafeInteger(employee?.annual_ctc_minor) || employee.annual_ctc_minor <= 0) {
    missing.push('annual_ctc_minor');
  }
  if (!missing.includes('joining_date')) {
    const date = new Date(employee.joining_date);
    if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== employee.joining_date) {
      missing.push('joining_date');
    }
  }
  if (employee?.employment_type !== undefined
      && !['full_time', 'contract', 'part_time'].includes(employee.employment_type)) {
    missing.push('employment_type');
  }
  for (const field of ['department', 'reporting_manager']) {
    if (employee?.[field] !== undefined && (typeof employee[field] !== 'string' || !employee[field].trim())) {
      missing.push(field);
    }
  }
  return missing;
}

export function createOnboardingServer({ secret, onboard, now = Date.now }) {
  return createServer(async (request, response) => {
    const reply = (status, body) => {
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      response.end(JSON.stringify(body));
    };

    if (request.url !== '/webhooks/hr') return reply(404, { error: 'not_found' });
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      return reply(405, { error: 'method_not_allowed' });
    }

    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of request.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > maxBodyBytes) {
          response.setHeader('Connection', 'close');
          request.resume();
          return reply(413, { error: 'payload_too_large' });
        }
        chunks.push(chunk);
      }
    } catch {
      return;
    }

    const body = Buffer.concat(chunks);
    if (!verifySignature(request.headers, body, secret, now)) {
      return reply(401, { error: 'invalid_signature' });
    }

    let event;
    try {
      event = JSON.parse(body.toString('utf8'));
    } catch {
      return reply(400, { error: 'invalid_json' });
    }
    if (typeof event?.type !== 'string') return reply(400, { error: 'missing_event_type' });
    if (event.type !== 'employee.joined') return reply(200, { status: 'ignored' });

    const fields = validate(event);
    if (fields.length) return reply(422, { error: 'needs_hr_review', fields });

    const input = {
      idempotency_key: 'hr-joined:' + createHash('sha256').update(event.employee_id.trim()).digest('hex'),
      annual_ctc_minor: event.employee.annual_ctc_minor,
    };
    for (const field of [...requiredFields, ...optionalFields]) {
      if (event.employee[field] !== undefined) input[field] = event.employee[field].trim();
    }

    try {
      const result = await onboard(input);
      if (result.needsReview) return reply(422, { error: 'needs_hr_review', fields: ['designation'] });
      return reply(200, { status: 'recorded', workflow_id: result.workflowId });
    } catch {
      return reply(502, { error: 'onboardflow_request_failed' });
    }
  });
}

export function createOnboardFlowClient({ url, token }) {
  return async (input) => {
    const client = new Client({ name: 'codex-project-onboarding', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: 'Bearer ' + token } },
    });
    const call = async (name, args) => {
      const reply = await client.callTool({ name, arguments: args }, undefined, { timeout: 30_000 });
      if (reply.isError) throw new Error('OnboardFlow tool request failed');
      const payload = reply.structuredContent
        ?? JSON.parse(reply.content?.find(part => part.type === 'text')?.text ?? 'null');
      return payload?.result ?? payload;
    };

    try {
      await client.connect(transport, { timeout: 10_000 });
      const policy = await call('get_onboarding_policy', {
        entity_type: 'employee',
        name: input.designation,
      });
      if (policy?.policy?.active !== true) return { needsReview: true };
      const result = await call('onboard_employee', input);
      const workflowId = result?.workflow_id ?? result?.workflow?.id ?? result?.workflowId;
      if (typeof workflowId !== 'string' || !workflowId) {
        throw new Error('Missing workflow reference');
      }
      return { workflowId };
    } finally {
      await client.close();
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { HR_WEBHOOK_SECRET, ONBOARDFLOW_TOKEN, ONBOARDFLOW_URL, PORT = '3000' } = process.env;
  if (!HR_WEBHOOK_SECRET || HR_WEBHOOK_SECRET.length < 32 || !ONBOARDFLOW_TOKEN) {
    throw new Error('Set HR_WEBHOOK_SECRET (32+ characters) and ONBOARDFLOW_TOKEN');
  }
  const url = new URL(ONBOARDFLOW_URL ?? 'https://onboardflow-platform.vercel.app/mcp');
  if (url.protocol !== 'https:') throw new Error('ONBOARDFLOW_URL must use HTTPS');
  const onboard = createOnboardFlowClient({ url, token: ONBOARDFLOW_TOKEN });
  createOnboardingServer({ secret: HR_WEBHOOK_SECRET, onboard }).listen(Number(PORT), () => {
    console.log('Onboarding webhook listening on port ' + PORT);
  });
}
