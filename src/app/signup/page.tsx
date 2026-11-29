import { Signup } from "@/components/signup";
export const dynamic = "force-dynamic";
export default function Page() {
  if (process.env.PUBLIC_SIGNUP_ENABLED === "false")
    return (
      <main className="consent">
        <h1>Workspace registration is closed</h1>
        <p>Contact your administrator for access.</p>
        <a className="text-link" href="/login">
          Sign in
        </a>
      </main>
    );
  return <Signup />;
}
