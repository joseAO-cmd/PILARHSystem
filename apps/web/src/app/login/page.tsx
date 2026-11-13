import { LoginForm } from "@/components/auth/LoginForm";
import { safeLocalPath } from "@/lib/safe-local-path";

export const metadata = { title: "Inicio de sesión" };

type LoginPageProps = { searchParams: Promise<{ next?: string | string[] }> };

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextPath = typeof params.next === "string" ? safeLocalPath(params.next) : "/";
  return <LoginForm nextPath={nextPath} />;
}
