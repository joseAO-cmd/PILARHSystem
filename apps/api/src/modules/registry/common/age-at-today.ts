export function ageAtToday(birthDate: Date | null): number | "" {
  if (!birthDate) return "";
  const today = new Date();
  let age = today.getFullYear() - birthDate.getUTCFullYear();
  const monthDifference = today.getMonth() - birthDate.getUTCMonth();
  if (monthDifference < 0 || (monthDifference === 0 && today.getDate() < birthDate.getUTCDate())) age--;
  return age >= 0 ? age : "";
}
