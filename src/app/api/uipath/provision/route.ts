import { callbackInput, runProvisioningStep } from "@/lib/joiner-accounts";
import { failure, json, limitedBytes } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = JSON.parse(
      (await limitedBytes(request, 4096)).toString("utf8"),
    );
    const ticket = request.headers
      .get("authorization")
      ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
    const validation = callbackInput.safeParse({ ...body, ticket });
    if (!validation.success)
      return json({ error: "Invalid provisioning request." }, 400);
    return json(await runProvisioningStep(validation.data));
  } catch (error) {
    return failure(error);
  }
}
