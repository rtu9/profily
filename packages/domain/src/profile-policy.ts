import type { ProfileFieldDefinition } from "./types";

const PROTECTED_VISIBILITIES = new Set(["protected"]);

export function canRecruiterReceiveField(field: ProfileFieldDefinition): boolean {
  return (
    !PROTECTED_VISIBILITIES.has(field.visibility) &&
    (field.visibility === "recruiter_visible" || field.visibility === "recruiter_searchable")
  );
}

export function canRecruiterFilterField(field: ProfileFieldDefinition): boolean {
  return field.allowRecruiterFilter && field.visibility === "recruiter_searchable";
}

export function canUseFieldForJobMatching(field: ProfileFieldDefinition): boolean {
  return field.allowJobMatching && field.visibility !== "protected";
}

export function validateFieldPolicy(field: ProfileFieldDefinition): string[] {
  const errors: string[] = [];
  if (field.visibility === "protected" && field.allowRecruiterFilter) {
    errors.push("protected_field_cannot_be_recruiter_filter");
  }
  if (field.visibility === "protected" && field.allowJobMatching) {
    errors.push("protected_field_cannot_drive_job_matching");
  }
  if (field.type === "select" || field.type === "multi_select") {
    if (!field.options || field.options.length === 0) errors.push("select_requires_options");
  }
  if (field.state === "mandatory" && field.visibility === "protected") {
    errors.push("protected_field_should_not_be_globally_mandatory");
  }
  return errors;
}
