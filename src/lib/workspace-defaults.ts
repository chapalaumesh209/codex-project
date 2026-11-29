import { one, type DB } from "./db";

// Starter records are synthetic, scoped to the newly created organization.
export async function initializeWorkspace(
  db: DB,
  ORG: string,
  includeExistingEmployees = false,
) {
  const departments: Record<string, { id: string; manager: string }> = {};
  for (const [name, managerName] of Object.entries({
    Engineering: "Ananya Rao",
    Product: "Rohan Mehta",
    "Human Resources": "Priya Nair",
    Finance: "Arjun Shah",
    Procurement: "Meera Iyer",
    "IT Operations": "Kiran Reddy",
  })) {
    const dep = await one(
      db,
      "INSERT INTO departments(organization_id,name) VALUES($1,$2) RETURNING id",
      [ORG, name],
    );
    const mgr = await one(
      db,
      "INSERT INTO managers(organization_id,department_id,full_name,title) VALUES($1,$2,$3,$4) RETURNING id",
      [
        ORG,
        dep!.id,
        managerName,
        `${name === "Human Resources" ? "HR" : name} Manager`,
      ],
    );
    departments[name] = { id: dep!.id, manager: mgr!.id };
  }
  for (const [slug, name] of Object.entries({
    employee_portal: "Employee Portal",
    engineering: "Engineering Workspace",
    documentation: "Internal Documentation",
    hr: "HR Workspace",
    finance: "Finance Workspace",
    procurement: "Procurement Workspace",
  }))
    await db.query(
      "INSERT INTO applications(organization_id,slug,name) VALUES($1,$2,$3)",
      [ORG, slug, name],
    );
  const roles: Record<string, string> = {
    "Product Engineer": "Engineering",
    "Software Engineer": "Engineering",
    "Product Manager": "Product",
    "Finance Analyst": "Finance",
    "HR Executive": "Human Resources",
    "Procurement Executive": "Procurement",
  };
  for (const [role, dept] of Object.entries(roles)) {
    const apps =
      dept === "Engineering"
        ? ["engineering"]
        : dept === "Finance"
          ? ["finance"]
          : dept === "Human Resources"
            ? ["hr"]
            : dept === "Procurement"
              ? ["procurement"]
              : [];
    await db.query(
      "INSERT INTO organization_policies(organization_id,entity_type,name,configuration) VALUES($1,$2,$3,$4)",
      [
        ORG,
        "employee",
        role,
        JSON.stringify({
          department_id: departments[dept].id,
          manager_id: departments[dept].manager,
          asset_category:
            dept === "Engineering" ? "engineering_laptop" : "standard_laptop",
          applications: ["employee_portal", "documentation", ...apps],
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
  }
  for (const category of [
    "IT Equipment",
    "Professional Services",
    "Office Supplies",
    "Software Services",
  ])
    await db.query(
      "INSERT INTO organization_policies(organization_id,entity_type,name,configuration) VALUES($1,$2,$3,$4)",
      [
        ORG,
        "vendor",
        category,
        JSON.stringify({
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
          applications: [],
          payment_terms: "Net 30",
          approval_threshold_minor: 10000000,
          required_reviews: ["bank_review", "tax_review"],
          independent_bank_verification: false,
          independent_tax_verification: false,
          requires_agreement: true,
          currency: "INR",
        }),
      ],
    );
  const templates: Record<string, [string, string]> = {
    offer_letter: [
      "Offer letter draft",
      "Dear {{name}},\n{{organization}} offers you the position of {{designation}} in {{department}}.\nProposed joining date: {{joining_date}}. Location: {{location}}.\nApproved annual CTC: {{annual_ctc}}. Approval: {{compensation_approval_reference}}.\nReporting manager: {{manager}}.\nThis is an unsigned draft. CTC is not take-home pay.",
    ],
    joining_letter: [
      "Joining document",
      "{{name}} joins {{organization}} as {{designation}} on {{joining_date}} at {{location}}.\nReport to {{manager}}. Employee reference: {{code}}.\nEmployment formalities remain pending until independently completed.",
    ],
    welcome_letter: [
      "Welcome to {{organization}}",
      "Welcome, {{name}}. Your joining date is {{joining_date}}.\nLocation: {{location}}. Reporting manager: {{manager}}.\nOrientation details are available in your secure portal.",
    ],
    confidentiality: [
      "Confidentiality agreement draft",
      "{{name}} agrees to protect the confidential business information of {{organization}} in accordance with applicable organizational policy.\nEffective date: {{joining_date}}.\nUnsigned draft; review and explicit acceptance required.",
    ],
    asset_acknowledgement: [
      "Asset acknowledgement",
      "Employee: {{name}} ({{code}}).\nReserved asset: {{asset}}.\nReservation does not confirm physical receipt. Handover must be recorded separately.",
    ],
    employment_sheet: [
      "Employment information sheet",
      "Name: {{name}}\nRole: {{designation}}\nDepartment: {{department}}\nManager: {{manager}}\nJoining date: {{joining_date}}\nLocation: {{location}}\nApproved CTC: {{annual_ctc}}",
    ],
    vendor_agreement: [
      "Vendor agreement draft",
      "Parties: {{organization}} and {{name}} ({{code}}).\nCategory: {{category}}. Registered address: {{registered_address}}.\nPayment terms: {{payment_terms}}. Currency: {{currency}}.\nActivation is subject to policy validation, required reviews, authorized approval and agreement acceptance. This agreement grants no permission to make payments.",
    ],
    vendor_welcome: [
      "Vendor welcome",
      "Welcome {{name}}.\nYour category is {{category}} and payment terms are {{payment_terms}}.\nPlease use your secure portal to supply missing information and review your agreement.",
    ],
  };
  for (const [kind, [title, body]] of Object.entries(templates))
    await db.query(
      "INSERT INTO document_templates(organization_id,kind,title,body) VALUES($1,$2,$3,$4)",
      [ORG, kind, title, body],
    );
  for (let i = 1; i <= 11; i++)
    await db.query(
      "INSERT INTO assets(organization_id,code,name,serial_number,category,specifications,location,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        ORG,
        `AST-${String(i).padStart(3, "0")}`,
        i <= 5 ? "Engineering laptop" : "Business laptop",
        `SYNTHETIC-BW-${i}`,
        i <= 5 ? "engineering_laptop" : "standard_laptop",
        JSON.stringify({
          memory: i <= 5 ? "32 GB" : "16 GB",
          storage: "512 GB SSD",
          model: i <= 5 ? "Developer workstation" : "Business notebook",
        }),
        "Hyderabad",
        i === 11
          ? "maintenance"
          : i >= 9 && includeExistingEmployees
            ? "assigned"
            : "available",
      ],
    );
  if (!includeExistingEmployees) return;
  // Two assigned seed devices have genuine synthetic employee associations.
  const policy = await one(
    db,
    "SELECT id FROM organization_policies WHERE name='HR Executive'",
  );
  for (let i = 9; i <= 10; i++) {
    const e = await one(
      db,
      "INSERT INTO entities(organization_id,type,code,name,policy_id,profile,status,source) VALUES($1,'employee',$2,$3,$4,$5,'active','seed') RETURNING id",
      [
        ORG,
        `EMP-SEED-${i}`,
        i === 9 ? "Demo HR Colleague" : "Demo Operations Colleague",
        policy!.id,
        JSON.stringify({
          designation: "HR Executive",
          location: "Hyderabad",
          joining_date: "2026-11-01",
          department_id: departments["Human Resources"].id,
          manager_id: departments["Human Resources"].manager,
          annual_ctc_minor: 60000000,
        }),
      ],
    );
    await db.query(
      "INSERT INTO asset_assignments(organization_id,asset_id,employee_id,status) SELECT $1,id,$2,'assigned' FROM assets WHERE code=$3",
      [ORG, e!.id, `AST-${String(i).padStart(3, "0")}`],
    );
  }
}
