import { PeopleContent } from "@/components/registry/PeopleContent";

export const metadata = { title: "Registrar persona" };

export default async function CreatePersonPage({ searchParams }: { searchParams: Promise<{ actividad?: string }> }) {
  const { actividad } = await searchParams;
  return <PeopleContent mode="register" activityRegistrationId={typeof actividad === "string" ? actividad : undefined} />;
}
