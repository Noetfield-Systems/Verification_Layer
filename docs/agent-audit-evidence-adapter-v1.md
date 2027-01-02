# Agent Audit evidence interoperability v1

## 1. Purpose and non-substitution

Noetfield Agent Audit is a GitHub PR evidence observer. Verification Layer remains the canonical artifact verifier, G0–G7 evaluator, signed-receipt issuer and audit trail.

An Agent Audit result of PASS (2/2) means only that:
- GitHub recorded a recognizable test-named job/step as successful for the exact current PR head SHA; and
- the configured deterministic test-integrity diff checks found no high-confidence deletion, skip/focus or assertion-loss signal.

It does not prove semantic correctness, security, artifact completeness, deployment safety, software supply-chain provenance or a valid G0–G7 result. It is not independently signed by Verification Layer. It must never be mapped to ALLOWED or used to bypass an existing G0–G7 gate.

## 2. Proposed metadata pointer (not yet wired)

An owner-approved future adapter may attach a small optional context object to an existing Verification Layer request/receipt metadata envelope:

```json
{
  "agent_audit": {
    "schema": "noetfield.agent-audit-reference.v1",
    "source_repository": "Noetfield-Systems/agent-audit-action",
    "source_pr": 4,
    "source_revision": "<40-hex-agent-audit-source-sha>",
    "repository_id": "<GitHub-repository-id>",
    "repository_full_name": "<owner>/<repo>",
    "pull_request_number": 123,
    "base_sha": "<40-hex-base-sha>",
    "head_sha": "<40-hex-pr-head-sha>",
    "proof_verdict": "PASS | FAIL | INCONCLUSIVE",
    "proof_score": "0/2 | 1/2 | 2/2",
    "workflow_run_ids": ["<provider-run-id>"],
    "job_ids": ["<provider-job-id>"],
    "evidence_uri": "https://github.com/<owner>/<repo>/pull/123",
    "observed_at": "<ISO-8601-UTC>",
    "analyzer_version": "<source-version>"
  }
}
```

This object is a pointer to source evidence, not an assertion by the Verification Layer. Do not include raw patches, job logs, PR text, App tokens or secrets. Do not persist repository code in the receipt metadata.

## 3. Binding and validation

- Require exact repository ID, PR number and head SHA. Reject stale/mismatched SHA references as non-applicable context.
- Verify the referenced PR and commit through GitHub or treat the fields as caller-supplied claims.
- Preserve the observed source URI and retrieval timestamp.
- Keep the Agent Audit PASS/FAIL/INCONCLUSIVE independent from the Verification Layer verdict.
- If the reference is absent, malformed or unavailable, continue the existing verification flow without upgrading or weakening any gate.
- A signed Verification Layer receipt may sign its own statement that it included a particular metadata pointer; it must not imply that it re-ran the Agent Audit engine unless that actually occurred.

## 4. Required future tests

- PASS does not turn any G0–G7 NOT_APPLICABLE/FAIL/INCONCLUSIVE into PASS.
- A stale head SHA is rejected or labelled stale.
- An Agent Audit FAIL does not create a false Verification Layer BLOCKED assertion unless the owner explicitly defines a separate policy.
- Agent Audit INCONCLUSIVE remains a missing/unknown evidence pointer.
- Cross-tenant receipt isolation and current API-key scopes remain unchanged.
- Existing receipt signature bytes and canonicalization remain backward compatible.

## 5. Status

Contract-only proposal. This PR does not modify API routes, schemas, G0–G7 implementation, HMAC/receipt signing, database tables, authentication, public signup or deployment. Wire only in a separate owner-reviewed change after the existing receipt-interoperability work is reconciled.

## Source references

- Agent Audit implementation: https://github.com/Noetfield-Systems/agent-audit-action/pull/4
- Verification Layer receipt interoperability v0: https://github.com/Noetfield-Systems/Verification_Layer/pull/13
- Verification Layer owner repository: https://github.com/Noetfield-Systems/Verification_Layer