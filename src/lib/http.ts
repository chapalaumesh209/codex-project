import { z } from "zod";
import { AppError } from "./db";
export function json(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}
export function failure(error: unknown) {
  if (error instanceof AppError)
    return json({ error: error.message, code: error.code }, error.status);
  if (error instanceof z.ZodError)
    return json(
      { error: z.prettifyError(error), code: "validation_error" },
      400,
    );
  if (error instanceof SyntaxError)
    return json({ error: "Request body is not valid JSON." }, 400);
  const detail = error instanceof Error ? error : undefined;
  const message = (detail?.message || "Unknown failure")
    .replace(/((?:postgres(?:ql)?|https?):\/\/[^:\s/@]+:)[^@\s/]+@/gi, "$1[redacted]@")
    .replace(/\b(password|passwd|pwd)\s*[=:]\s*[^\s,;]+/gi, "$1=[redacted]")
    .slice(0, 300);
  console.error("OnboardFlow request failed:", {
    name: detail?.name || "UnknownError",
    code: (error as { code?: unknown })?.code,
    message,
  });
  return json(
    {
      error:
        "Request could not be completed. Check server configuration and persisted execution history.",
    },
    500,
  );
}
export async function limitedBytes(req: Request, maximum: number) {
  if (Number(req.headers.get("content-length")) > maximum)
    throw new AppError(413, "Request is too large.");
  const reader = req.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maximum) {
        await reader.cancel();
        throw new AppError(413, "Request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}
export async function readJson(req: Request) {
  return JSON.parse(
    (await limitedBytes(req, 1024 * 1024)).toString("utf8") || "{}",
  );
}
