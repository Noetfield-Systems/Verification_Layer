# mcp-foundry package evidence — coding-independent-verification

- Team mission: MCP Foundry Company OS: runtime + connector product state
- Team lead: mcp-foundry-lead (MCP Foundry Company OS Lead) — owns claim/assignment/budget/handoff/receipt; verifier independent
- Package: coding-independent-verification — Independent coding agent verifier and source-bound receipts
- Owner source: Noetfield-Systems/Verification_Layer#10 · Status at claim: VERIFYING
- Executed by internal Noetfield runtime `noetfield-founder-os-followup-runtime` at 2026-12-28T16:00:02.887Z. External tools are not the runtime.
- Do now (WorkBoard): V2 shared exact branded/direct release verifier succeeded, no repeat deployment. Reuse immutable preview/current version and bounded canonical readback for other owner releases. Existing #14 native signer/WorkPacket/job/lease crosswalk remains uncommissioned; require real independent artifact receipt, not static asset proof.
- Definition of done (WorkBoard): ○ Reproducible exact tests and source/artifact binding; ○ Persisted independent receipt, denial on forged/source mismatch

## Commander opinion + next workflow (Workers AI)

Opinion: The current V2 shared release verifier is satisfactory, and reusing the immutable preview version for other owner releases is the most efficient approach. However, the existing #14 native signer/WorkPacket/job/lease crosswalk requires a genuine independent artifact receipt to ensure authenticity.

Next workflow:
1. Integrate the V2 verifier with the existing #14 native signer/WorkPacket/job/lease crosswalk.
2. Implement a mechanism to generate independent artifact receipts for each release.

Evidence required: Reproducible exact tests demonstrating source/artifact binding, and persisted independent receipts that deny forged or source-mismatched artifacts. This will ensure the integrity and authenticity of the releases, and provide a reliable foundation for future deployments.

## Live probes (this team's own check)

- OK https://mcp.noetfield.com/ -> 200

## Owner repo readback

- Noetfield-Systems/Verification_Layer default branch `main`, open issues/PRs: 4, pushed 2026-12-28T05:21:28Z

## Verifier gate

Independent verifier: PR diff must be exactly this evidence file, CI checks must not fail, content hash must match the receipt. Merge only then. No fake DONE: WorkBoard DoD items beyond this evidence slice remain open on the owner issue.
