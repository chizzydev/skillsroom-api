# Evidence Retention Policy

The web app owns provider-backed evidence objects and sidecar metadata. The API owns evidence access audit events.

## Audit Expectations

Evidence access audit events include retention fields when the web app can derive them:

- `retention_state`
- `retain_until`
- `legal_hold`

The API accepts and stores these fields in `security_events.metadata`.

## Retention Actions

Supported evidence audit actions now include:

- `allowed`
- `denied`
- `invalid_request`
- `metadata_mismatch`
- `not_found`
- `retention_expired`
- `legal_hold_applied`
- `legal_hold_released`
- `exported`
- `chain_reviewed`
- `quarantined`
- `restored`
- `deletion_requested`
- `deletion_approved`
- `deletion_rejected`
- `deleted`

Expired evidence access uses `retention_expired` and should return HTTP `410`.

Legal-hold mutations are stored as evidence audit events so operators can reconstruct who applied or released a hold and when.

Evidence export manifests use `exported` so operators can reconstruct who generated an evidence package and when.

Chain-of-custody reviews use `chain_reviewed` so reviews themselves become part of the audit timeline.

Evidence quarantine uses `quarantined` when the web app moves media out of active serving, and `restored` when an operator returns that media to active storage.

Permanent deletion uses `deletion_requested`, `deletion_approved`, `deletion_rejected`, and `deleted`. The web app owns the provider/sidecar deletion workflow; the API stores the audit trail.

## Closed Beta Policy

- Default evidence retention is 180 days from upload.
- Legal-hold evidence remains available under normal access control.
- Legacy files without sidecar metadata are not automatically purged.
- Cleanup is quarantine-first in closed beta.
- Permanent deletion is approval-gated and deletes media only; sidecar tombstones remain for reconciliation.

## Provider Migration Readiness

The API remains storage-provider agnostic. The web app owns provider migration checks and must continue sending provider-independent audit metadata after any future storage switch.

Future provider migrations must preserve:

- file name
- context type
- context ID
- uploader
- MIME type
- evidence type
- byte size
- SHA-256
- retention state
- retain-until timestamp
- legal-hold state
- cleanup state

No API route change is required for provider migration unless the audit contract changes.
