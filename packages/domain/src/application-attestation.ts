const HUMAN_REQUIRED_KEYS = new Set([
  "legal_signature",
  "criminal_history",
  "conflict_of_interest",
  "government_relationship",
  "export_control_attestation",
  "work_authorization_attestation",
  "salary_expectation",
  "relocation_commitment",
]);

export interface AnswerSource {
  fieldKey: string;
  value: unknown;
  source: "profile" | "preference" | "generic_ai" | "personalized_ai";
}

export function canAutofillAttestation(answer: AnswerSource): boolean {
  if (!HUMAN_REQUIRED_KEYS.has(answer.fieldKey)) return true;
  return answer.source === "profile" || answer.source === "preference";
}

export function requiresExplicitCandidateFact(fieldKey: string): boolean {
  return HUMAN_REQUIRED_KEYS.has(fieldKey);
}
