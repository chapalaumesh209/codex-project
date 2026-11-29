import { Suspense } from "react";
import { Connect } from "@/components/login";
export default function Page() {
  return (
    <Suspense fallback={<p>Loading connection request…</p>}>
      <Connect />
    </Suspense>
  );
}
