import { z } from "zod";
const text = z.string().trim().min(1).max(300);
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T00:00:00Z");
    return !isNaN(+d) && d.toISOString().slice(0, 10) === v;
  }, "Use a real calendar date.");
export const evidenceSchema = z
  .object({
    kind: text,
    reference: text,
    fields: z.record(
      z.string(),
      z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]),
    ),
    sources: z.record(z.string(), z.string().max(2000)).default({}),
    notes: z.string().max(4000).default(""),
  })
  .strict();
const common = {
  idempotency_key: z.string().min(8).max(150),
  evidence: z.array(evidenceSchema).max(20).default([]),
};
export const employeeSchema = z
  .object({
    ...common,
    full_name: text,
    designation: text,
    joining_date: date,
    location: text,
    department: text.optional(),
    reporting_manager: text.optional(),
    employment_type: z
      .enum(["full_time", "contract", "part_time"])
      .default("full_time"),
    personal_email: z.email().max(254).optional(),
    phone: z
      .string()
      .regex(/^\+?[0-9 ()-]{7,25}$/)
      .optional(),
    annual_ctc_minor: z.number().int().positive().max(1e12),
    compensation_approval_reference: text,
  })
  .strict();
export const vendorSchema = z
  .object({
    ...common,
    legal_name: text,
    category: text,
    trading_name: text.optional(),
    business_type: text.optional(),
    registration_reference: text.optional(),
    gstin: z
      .string()
      .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/)
      .optional(),
    pan: z
      .string()
      .regex(/^[A-Z]{5}\d{4}[A-Z]$/)
      .optional(),
    registered_address: z.string().min(5).max(1000).optional(),
    contact_person: text.optional(),
    contact_email: z.email().max(254).optional(),
    contact_phone: z
      .string()
      .regex(/^\+?[0-9 ()-]{7,25}$/)
      .optional(),
    bank_account_holder: text.optional(),
    bank_account_reference: z
      .string()
      .regex(/^\d{8,22}$/)
      .optional(),
    ifsc: z
      .string()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/)
      .optional(),
    annual_contract_minor: z.number().int().nonnegative().max(1e12).optional(),
  })
  .strict();
export const employeePatch = employeeSchema
  .omit({ idempotency_key: true, evidence: true })
  .partial()
  .strict();
export const vendorPatch = vendorSchema
  .omit({ idempotency_key: true, evidence: true })
  .partial()
  .strict();
export const updateSchema = z
  .object({
    revision: z.number().int().positive(),
    changes: z.record(z.string(), z.unknown()),
  })
  .strict();
export const policyConfig = z
  .object({
    department_id: z.uuid().optional(),
    manager_id: z.uuid().optional(),
    asset_category: text.optional(),
    applications: z.array(text).max(20).default([]),
    required_fields: z.array(text),
    required_documents: z.array(text),
    orientation_minutes: z.number().int().min(15).max(240).default(60),
    payment_terms: z.enum(["Net 15", "Net 30", "Net 45"]).default("Net 30"),
    approval_threshold_minor: z.number().int().nonnegative().default(10000000),
    required_reviews: z
      .array(z.enum(["bank_review", "tax_review"]))
      .default([]),
    independent_bank_verification: z.boolean().default(false),
    independent_tax_verification: z.boolean().default(false),
    requires_agreement: z.boolean().default(true),
    currency: z.enum(["INR", "USD", "EUR"]).default("INR"),
  })
  .strict();
export const SHIVA = {
  full_name: "Shiva",
  designation: "Product Engineer",
  joining_date: "2026-12-15",
  location: "Hyderabad",
  annual_ctc_minor: 120000000,
  compensation_approval_reference: "SYNTHETIC-DEMO-CTC-APPROVAL-001",
  employment_type: "full_time" as const,
};
export const DEMO_VENDOR = {
  legal_name: "Sri Lakshmi Technologies",
  category: "IT Equipment",
  registration_reference: "SYNTHETIC-REG-SLT-001",
  gstin: "36ABCDE1234F1Z5",
  pan: "ABCDE1234F",
  registered_address: "Synthetic office, Hyderabad, Telangana",
  contact_person: "Demo Vendor Contact",
  contact_email: "supplier@example.com",
  bank_account_holder: "Sri Lakshmi Technologies",
  bank_account_reference: "000012340001",
  ifsc: "DEMO0000001",
  annual_contract_minor: 5000000,
  evidence: [
    {
      kind: "business_registration",
      reference: "synthetic-registration.txt",
      fields: { registration_reference: "SYNTHETIC-REG-SLT-001" },
      sources: { registration_reference: "Demo registration line 2" },
      notes: "Synthetic demo. Original not transferred.",
    },
    {
      kind: "tax_registration",
      reference: "synthetic-tax.txt",
      fields: { gstin: "36ABCDE1234F1Z5", pan: "ABCDE1234F" },
      sources: { gstin: "Demo tax lines 2–3" },
      notes: "Synthetic format data; no government verification.",
    },
    {
      kind: "bank_proof",
      reference: "synthetic-bank.txt",
      fields: { bank_account_reference: "000012340001", ifsc: "DEMO0000001" },
      sources: { bank_account_reference: "Demo proof line 2" },
      notes: "Synthetic proof; no bank verification.",
    },
  ],
};
