export type PortalIdentity = { id: string; name: string; type: string };

export function portalPath(entity: PortalIdentity) {
  const kind = entity.type === "employee" ? "employees" : "vendors";
  const slug =
    entity.name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64)
      .replace(/-+$/g, "") || entity.type;
  return `/portal/${kind}/${encodeURIComponent(entity.id)}/${slug}`;
}

export const portalStorageKey = (entityId: string) => `of_portal:${entityId}`;
