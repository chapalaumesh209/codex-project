import { Login } from "@/components/login";
export default function Page() {
  return <Login allowSignup={process.env.PUBLIC_SIGNUP_ENABLED !== "false"} />;
}
