import { cp, mkdir } from "node:fs/promises";
await mkdir(".next/standalone/.next", { recursive: true });
await cp(".next/static", ".next/standalone/.next/static", { recursive: true });
// Git does not preserve an empty public directory in a fresh checkout.
await mkdir("public", { recursive: true });
await cp("public", ".next/standalone/public", { recursive: true });
console.log("Standalone server packaged with static assets.");
