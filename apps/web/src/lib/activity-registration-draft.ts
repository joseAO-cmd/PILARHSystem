import type { ActivityForm } from "@/components/registry/ActivityFormFields";
import type { RosterPerson } from "@/lib/registry-api";

export type RosterParticipantDetails = { observations: string; signatureRecorded: boolean };

export type ActivityRegistrationDraft = {
  form: ActivityForm;
  organization: string;
  personIds: string[];
  details: Record<string, RosterParticipantDetails>;
  newPeople: RosterPerson[];
  search: string;
};

export const rosterParticipantLimit = 1000;
export const outsideRosterObservation = "No existe en el listado inicial";

export function activityRegistrationDraftKey(userId: string, draftId: string, extras = false) {
  return `dcm:${extras ? "psdel-extra-activity" : "activity"}-registration:${userId}:${draftId}`;
}

export function readActivityRegistrationDraft(userId: string, draftId: string, extras = false): ActivityRegistrationDraft | null {
  if (!/^[0-9a-f]{32}$/.test(draftId)) return null;
  const saved = sessionStorage.getItem(activityRegistrationDraftKey(userId, draftId, extras));
  return saved ? JSON.parse(saved) as ActivityRegistrationDraft : null;
}
