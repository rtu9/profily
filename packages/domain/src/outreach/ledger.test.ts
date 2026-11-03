import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isEligibleForDispatch,
  validatePreDispatch,
  type PreDispatchValidationInput,
} from "./ledger";

describe("Outreach pre-dispatch and send ledger domain validation", () => {
  const validBaseInput: PreDispatchValidationInput = {
    gmailConnected: true,
    automationEnabled: true,
    isExplicitReviewedSend: false,
    draft: {
      id: "draft_001",
      subject: "Connecting regarding distributed systems",
      bodyText:
        "Hi Alex,\n\nI saw your work at Acme Cloud and wanted to connect.\n\nBest,\nOperator",
      status: "drafted",
    },
    contact: {
      id: "cont_001",
      email: "alex@acmecloud.com",
      domain: "acmecloud.com",
      evidenceExcerpt: "Engineering leadership: Alex Rivera, VP. Contact: alex@acmecloud.com",
      evidenceUrl: "https://acmecloud.com/team",
    },
    suppressions: [],
    priorSendStates: [],
  };

  it("accepts a perfectly valid pre-dispatch configuration", () => {
    const result = validatePreDispatch(validBaseInput);
    assert.equal(result.valid, true);
    assert.equal(result.rejectionCode, undefined);
  });

  it("permits explicit reviewed send even if automation is paused", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      automationEnabled: false,
      isExplicitReviewedSend: true,
    });
    assert.equal(result.valid, true);
  });

  it("rejects when Gmail account is not connected", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      gmailConnected: false,
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "not_connected");
  });

  it("rejects when automation is paused and not an explicit send", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      automationEnabled: false,
      isExplicitReviewedSend: false,
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "automation_disabled");
  });

  it("rejects when draft has no contact", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      contact: null,
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "missing_contact");
  });

  it("rejects when contact lacks verified source evidence", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      contact: {
        ...validBaseInput.contact!,
        evidenceUrl: "",
      },
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "missing_evidence");
  });

  it("rejects when contact email does not appear in verbatim source excerpt", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      contact: {
        ...validBaseInput.contact!,
        evidenceExcerpt: "General inquiries only at info@acmecloud.com",
      },
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "email_not_in_source");
  });

  it("rejects when draft contains unresolved placeholders", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      draft: {
        ...validBaseInput.draft,
        bodyText: "Hi {{NAME}},\n\nI wanted to discuss [TODO: insert topic].",
      },
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "unresolved_placeholders");
  });

  it("rejects when recipient email is on tenant suppression list", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      suppressions: [{ email: "alex@acmecloud.com", domain: null }],
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "suppressed");
  });

  it("rejects when recipient domain is on tenant suppression list", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      suppressions: [{ email: null, domain: "acmecloud.com" }],
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "suppressed");
  });

  it("blocks duplicate dispatch when draft was already accepted by Gmail", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      priorSendStates: ["accepted_by_gmail"],
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "already_sent");
  });

  it("strictly blocks blind retry when draft has uncertain status", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      priorSendStates: ["uncertain"],
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "uncertain_dispatch_blocked");
  });

  it("blocks concurrent in-flight dispatch", () => {
    const result = validatePreDispatch({
      ...validBaseInput,
      priorSendStates: ["sending"],
    });
    assert.equal(result.valid, false);
    assert.equal(result.rejectionCode, "in_flight");
  });

  it("verifies dispatch eligibility across send states", () => {
    assert.equal(isEligibleForDispatch(null), true);
    assert.equal(isEligibleForDispatch("pending"), true);
    assert.equal(isEligibleForDispatch("rejected"), true);
    assert.equal(isEligibleForDispatch("sending"), false);
    assert.equal(isEligibleForDispatch("accepted_by_gmail"), false);
    assert.equal(isEligibleForDispatch("uncertain"), false);
    assert.equal(isEligibleForDispatch("suppressed"), false);
  });
});
