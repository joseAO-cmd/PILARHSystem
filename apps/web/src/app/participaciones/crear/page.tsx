import { ActivityChooserContent } from "@/components/registry/ActivityChooserContent";

export const metadata = { title: "Agregar participante" };

export default function CreateParticipationPage() {
  return <ActivityChooserContent flow="participations" />;
}
