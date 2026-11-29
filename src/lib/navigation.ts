// Accept only local application destinations.
export function safeNextPath(next: string | null, base: string) {
  try {
    const destination = new URL(next || "/app", base);
    if (
      destination.origin === new URL(base).origin &&
      (destination.pathname === "/app" ||
        destination.pathname.startsWith("/app/"))
    )
      return destination.pathname + destination.search + destination.hash;
  } catch {}
  return "/app";
}
