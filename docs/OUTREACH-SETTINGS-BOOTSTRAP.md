# Owner-reviewed scheduler settings bootstrap

Profily's dispatcher and worker require four validated database settings.
They no longer invent in-source numeric defaults if a setting is missing.
Production operators must independently verify approval from the system
Owner and run the explicit bootstrap once with a separately authorized
PostgreSQL role. The script does not overwrite previously configured
settings, invokes no Gmail or other provider API, and writes an audit event.

Required environment values (positive, safe integers; values shown are
illustrative and must be reviewed by the Owner):

```text
OUTREACH_OWNER_BOOTSTRAP_APPROVAL=verified-owner
OUTREACH_DISPATCHER_BATCH_SIZE=10
OUTREACH_DISPATCHER_INTERVAL_SECONDS=60
OUTREACH_WORKER_LEASE_SECONDS=300
OUTREACH_WORKER_MAX_ATTEMPTS=3
```

Run `npm run outreach:bootstrap-settings` from the workspace after a
verified PostgreSQL migration/backup. This command can create settings
in any environment; use only the intended credential and authorization.
Never commit `DATABASE_URL` or an approval secret.
