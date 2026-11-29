import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { AppError, one, type DB, type Actor, audit } from "./db";
import { hash } from "./security";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MIB } from "./limits";
// PDFs use built-in fonts. Unsupported Unicode is transliterated deterministically.
function printable(s: string) {
  return s
    .replace(/₹/g, "INR ")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7e\n]/g, "?");
}
export async function renderPdf(title: string, body: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  pdf.setAuthor("OnboardFlow");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage([595, 842]),
    y = 780;
  const write = (line: string, size = 11, font = regular) => {
    if (y < 65) {
      page = pdf.addPage([595, 842]);
      y = 780;
    }
    page.drawText(line, { x: 48, y, size, font, color: rgb(0.13, 0.16, 0.21) });
    y -= size + 9;
  };
  write("ONBOARDFLOW / BRIGHTWAVE", 10, bold);
  y -= 16;
  write(printable(title), 20, bold);
  y -= 12;
  for (const paragraph of printable(body).split("\n")) {
    let line = "";
    for (const word of paragraph.split(" ")) {
      const candidate = line ? line + " " + word : word;
      if (regular.widthOfTextAtSize(candidate, 11) > 495 && line) {
        write(line);
        line = word;
      } else line = candidate;
    }
    write(line);
  }
  y -= 20;
  write(
    "Synthetic demonstration document. No signature or independent verification is implied.",
    9,
  );
  return Buffer.from(await pdf.save());
}
export async function generateDocuments(
  db: DB,
  a: Actor,
  entity: Record<string, any>,
  kinds: string[],
  values: Record<string, string>,
) {
  const ids: string[] = [];
  for (const kind of kinds) {
    const template = await one(
      db,
      "SELECT * FROM document_templates WHERE kind=$1 AND active=true",
      [kind],
    );
    if (!template)
      throw new AppError(
        409,
        `Approved document template is missing: ${kind}.`,
      );
    const current = await one(
      db,
      "SELECT * FROM documents WHERE entity_id=$1 AND kind=$2 ORDER BY version DESC LIMIT 1",
      [entity.id, kind],
    );
    if (current && current.entity_revision === entity.revision) {
      ids.push(current.id);
      continue;
    }
    const body = template.body.replace(
      /\{\{([a-z_]+)\}\}/g,
      (_m: string, k: string) =>
        values[k] || "[Required information not supplied]",
    );
    const bytes = await renderPdf(template.title, body);
    const accept = [
      "offer_letter",
      "confidentiality",
      "asset_acknowledgement",
      "vendor_agreement",
    ].includes(kind);
    const doc = await one(
      db,
      `INSERT INTO documents(organization_id,entity_id,kind,title,filename,mime_type,bytes,sha256,version,origin,template_version,entity_revision,status,requires_acceptance) VALUES($1,$2,$3,$4,$5,'application/pdf',$6,$7,$8,'generated',$9,$10,$11,$12) RETURNING id`,
      [
        a.orgId,
        entity.id,
        kind,
        template.title,
        `${entity.code}-${kind}-v${(current?.version || 0) + 1}.pdf`,
        bytes,
        hash(bytes),
        (current?.version || 0) + 1,
        template.version,
        entity.revision,
        accept ? "pending_acceptance" : "generated",
        accept,
      ],
    );
    ids.push(doc!.id);
  }
  return ids;
}
export async function storeUpload(
  db: DB,
  a: Actor,
  entityId: string,
  kind: string,
  file: { name: string; type: string; bytes: Buffer },
) {
  if (file.bytes.length > MAX_UPLOAD_BYTES || !file.bytes.length)
    throw new AppError(
      400,
      `Upload a non-empty file up to ${MAX_UPLOAD_MIB} MB.`,
    );
  const supported = [
    "text/plain",
    "application/pdf",
    "image/png",
    "image/jpeg",
  ];
  if (!supported.includes(file.type))
    throw new AppError(
      400,
      "Supported file types: PDF, plain text, PNG and JPEG.",
    );
  if (
    file.type === "application/pdf" &&
    !file.bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))
  )
    throw new AppError(400, "File does not have a valid PDF header.");
  if (
    file.type === "image/png" &&
    file.bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
  )
    throw new AppError(400, "Invalid PNG header.");
  if (
    file.type === "image/jpeg" &&
    file.bytes.subarray(0, 3).toString("hex") !== "ffd8ff"
  )
    throw new AppError(400, "Invalid JPEG header.");
  const e = await one(
    db,
    "SELECT id,revision FROM entities WHERE id=$1 FOR UPDATE",
    [entityId],
  );
  if (!e) throw new AppError(404, "Profile not found.");
  const prev = await one(
    db,
    "SELECT max(version) AS version FROM documents WHERE entity_id=$1 AND kind=$2",
    [entityId, kind],
  );
  const name =
    file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "document";
  const r = await one(
    db,
    `INSERT INTO documents(organization_id,entity_id,kind,title,filename,mime_type,bytes,sha256,version,origin,entity_revision,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'uploaded',$10,'awaiting_processing') RETURNING id,title,status`,
    [
      a.orgId,
      entityId,
      kind,
      kind.replaceAll("_", " "),
      name,
      file.type,
      file.bytes,
      hash(file.bytes),
      (prev?.version || 0) + 1,
      e.revision,
    ],
  );
  await audit(db, a, "document.uploaded", entityId, {
    document_id: r!.id,
    kind,
    sha256: hash(file.bytes),
  });
  return r;
}
