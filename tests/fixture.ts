import { randomUUID } from "node:crypto";
import { transaction, tenant, one, type Actor } from "../src/lib/db";
import { passwordHash } from "../src/lib/security";
export async function fixture() {
  const orgId = randomUUID(),
    userId = randomUUID(),
    email = `test-${userId}@example.com`,
    password = "Synthetic-Test-Password-2026!";
  await transaction(async (db) => {
    await db.query(
      "INSERT INTO organizations(id,name,email_domain,currency,settings) VALUES($1,$2,$3,$4,$5)",
      [
        orgId,
        "Isolated test organization",
        "example.com",
        "INR",
        '{"synthetic":true}',
      ],
    );
    await db.query(
      "INSERT INTO users(id,email,full_name,password_hash) VALUES($1,$2,$3,$4)",
      [userId, email, "Test Owner", passwordHash(password)],
    );
    await db.query(
      "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'owner')",
      [orgId, userId],
    );
  });
  const a: Actor = { orgId, userId, role: "owner", source: "web" };
  await tenant(a, async (db) => {
    const d = await one(
      db,
      "INSERT INTO departments(organization_id,name) VALUES($1,'Engineering') RETURNING id",
      [orgId],
    );
    const m = await one(
      db,
      "INSERT INTO managers(organization_id,department_id,full_name,title) VALUES($1,$2,'Test Engineering Manager','Engineering Manager') RETURNING id",
      [orgId, d!.id],
    );
    const h = await one(
      db,
      "INSERT INTO departments(organization_id,name) VALUES($1,'Finance') RETURNING id",
      [orgId],
    );
    const hm = await one(
      db,
      "INSERT INTO managers(organization_id,department_id,full_name,title) VALUES($1,$2,'Test Finance Manager','Finance Manager') RETURNING id",
      [orgId, h!.id],
    );
    for (const slug of [
      "employee_portal",
      "engineering",
      "documentation",
      "finance",
    ])
      await db.query(
        "INSERT INTO applications(organization_id,name,slug) VALUES($1,$2,$2)",
        [orgId, slug],
      );
    for (const name of ["Product Engineer", "Finance Analyst"])
      await db.query(
        "INSERT INTO organization_policies(organization_id,entity_type,name,configuration) VALUES($1,'employee',$2,$3)",
        [
          orgId,
          name,
          JSON.stringify({
            department_id: name === "Product Engineer" ? d!.id : h!.id,
            manager_id: name === "Product Engineer" ? m!.id : hm!.id,
            asset_category:
              name === "Product Engineer"
                ? "engineering_laptop"
                : "standard_laptop",
            applications:
              name === "Product Engineer"
                ? ["employee_portal", "engineering", "documentation"]
                : ["employee_portal", "finance", "documentation"],
            required_fields: ["personal_email", "phone"],
            required_documents: [
              "identity_information",
              "education_record",
              "employment_information",
            ],
            orientation_minutes: 60,
            currency: "INR",
          }),
        ],
      );
    for (const category of ["IT Equipment", "Professional Services"])
      await db.query(
        "INSERT INTO organization_policies(organization_id,entity_type,name,configuration) VALUES($1,'vendor',$2,$3)",
        [
          orgId,
          category,
          JSON.stringify({
            applications: [],
            required_fields: [
              "registration_reference",
              "registered_address",
              "contact_person",
              "contact_email",
              "gstin",
              "pan",
              "bank_account_holder",
              "bank_account_reference",
              "ifsc",
            ],
            required_documents: [
              "business_registration",
              "tax_registration",
              "bank_proof",
            ],
            payment_terms: category === "IT Equipment" ? "Net 30" : "Net 45",
            approval_threshold_minor: 10000000,
            required_reviews: ["bank_review", "tax_review"],
            requires_agreement: true,
            currency: "INR",
          }),
        ],
      );
    for (const kind of [
      "offer_letter",
      "joining_letter",
      "welcome_letter",
      "confidentiality",
      "employment_sheet",
      "asset_acknowledgement",
      "vendor_agreement",
      "vendor_welcome",
    ])
      await db.query(
        "INSERT INTO document_templates(organization_id,kind,title,body) VALUES($1,$2,$3,$4)",
        [
          orgId,
          kind,
          kind,
          `${kind}\n{{name}} {{designation}} joins {{joining_date}} at {{location}}. Manager: {{manager}}. CTC {{annual_ctc}}. Terms {{payment_terms}}. Asset {{asset}}.`,
        ],
      );
    for (let i = 0; i < 7; i++)
      await db.query(
        "INSERT INTO assets(organization_id,code,name,serial_number,category,specifications,location,status) VALUES($1,$2,'Synthetic laptop',$3,$4,'{}','Hyderabad','available')",
        [
          orgId,
          `TEST-AST-${i}`,
          `${orgId}-${i}`,
          i < 6 ? "engineering_laptop" : "standard_laptop",
        ],
      );
  });
  return { a, email, password };
}
