# Protected production deployment head — CI validation

Date: 2026-09-30

Validated branch: `production/razorpay-floci-hardening`

Validated commit: `b07e07dbd358f63bd0936cf31f90c1c7e8c2de0f`

GitHub Actions CI run: `36645406303`

Result: **pass**

The full CI workflow completed successfully for the branch head after the protected production-deployment validation receipt was committed. This validates the repository-side separation between Floci AZ-centered CI and the credentialed production deployment boundary without exercising or weakening the external-only production gates.

Artifact `ci-evidence-36645406303-1` was created at `2026-09-29T23:32:50Z` and expires at `2026-09-30T23:32:49Z`, confirming the required one-day CI evidence retention on this validated head.

This receipt does not claim live Azure Static Web Apps, Azure SQL, Razorpay, RazorpayX, AgentOrbit/the configured OpenAI-compatible AI endpoint, DNS, or provider-webhook validation. Those gates remain external-only until suitable credentials and target services are available.

No secrets or credential values are recorded here.
