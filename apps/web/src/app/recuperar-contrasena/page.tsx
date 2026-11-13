import { PasswordRecoveryForm } from "@/components/auth/PasswordRecoveryForm";

export const metadata = { title: "Recuperar contraseña" };

type PasswordRecoveryPageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

export default async function PasswordRecoveryPage({ searchParams }: PasswordRecoveryPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  return <PasswordRecoveryForm token={token} />;
}
