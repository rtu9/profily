export default function Verification() {
  return (
    <div className="max-w-5xl mx-auto p-6">
      <h1 className="text-4xl font-bold">Background verification</h1>
      <p className="opacity-70 mt-2">
        Verification is ticket-scoped: verifier access exists only for consented candidates and
        claims in an open ticket.
      </p>
      <div className="steps steps-vertical lg:steps-horizontal w-full my-8">
        <div className="step step-primary">Select verifier</div>
        <div className="step">Confirm candidates</div>
        <div className="step">Consent</div>
        <div className="step">Pay</div>
        <div className="step">Verify claims</div>
        <div className="step">Close ticket</div>
        <div className="step">Dodo payout</div>
      </div>
      <div className="alert alert-info">
        <span>
          The requester pays the owner through Dodo. A valid Approved or Rejected completion earns
          the verifier&apos;s snapshotted base amount subject to SLA/refund/fraud rules. The
          platform then submits a second Dodo Distribution disbursement when that capability is
          enabled for the owner account.
        </span>
      </div>
      <div className="card bg-base-200 mt-6">
        <div className="card-body">
          <h2 className="card-title">What a verifier records</h2>
          <p>
            Each claim records the category, expected snapshot/hash, evidence or authoritative
            source method, outcome, discrepancy reason, verification date and freshness. Editing the
            verified source field stales that attestation without deleting audit history.
          </p>
        </div>
      </div>
    </div>
  );
}
