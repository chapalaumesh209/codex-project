import { Workspace } from "@/components/workspace";
import { notFound } from "next/navigation";
export default async function App({
  params,
}: {
  params: Promise<{ path?: string[] }>;
}) {
  const path = (await params).path || [];
  if (path[0] === "vendors") notFound();
  return <Workspace path={path} />;
}
