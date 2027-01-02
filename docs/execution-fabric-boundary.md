# Execution Fabric verification boundary

**Status:** Source-owner scope clarification; no new verification authority is commissioned by this document.  
**Existing owner:** Verification_Layer  
**Related proposed service:** NOETFIELD-INDEPENDENT-VERIFIER (Draft PR #1)  
**Normative cross-repo contract:** INTEGRATION-STANDARDS Execution Fabric Standard.

## 1. What this repository continues to verify

Verification_Layer continues to own its existing product/content/business artifact verification scope:
- the current eight deterministic application/artifact gates;
- project-scoped verification API and evidence isolation;
- HMAC process receipts and PostgreSQL audit records within the documented product scope;
- the existing customer/operator verification experience and its own acceptance tests.

The README is explicit that the current HMAC receipt does not by itself establish third-party supply-chain verification, non-repudiation or an independently audited software build. That limit remains.

## 2. What it must not claim

The existing eight product/content gates do not prove:
- which exact source commit or immutable archive was built;
- whether the source manifest and archive bytes were independently reread;
- whether the Runner's durable receipt is authentic and complete;
- whether NCSP permit/lease was reserved and consumed once, remained valid, and matched the tenant/Run/attempt;
- whether the executor image/deployment/configuration was pinned and isolated;
- whether the output artifact was produced by the declared build definition;
- SLSA conformance or an in-toto-attested supply-chain chain.

A product quality ACCEPT is therefore not an execution provenance ACCEPT. Conversely, verified build provenance does not prove the product is correct, accessible, visually high-quality or commercially acceptable.

## 3. Proposed specialized execution provenance adapter

The proposed NOETFIELD-INDEPENDENT-VERIFIER service would validate only the bounded Noetfield Execution Fabric path:
1. independently reread the canonical Runway receipt;
2. independently reread NCSP source archive and source manifest bytes;
3. recompute archive, manifest and receipt SHA-256 digests;
4. read NCSP permit/lease state, fencing token, revocation epoch, expiry and single-use consumption;
5. bind the exact HeavyExecutor image/config/deployment identity and typed handler;
6. emit ACCEPT / REJECT / INCONCLUSIVE;
7. request attestation signing and persistence from NCSP, which holds the verifier key handle.

It must not duplicate this repository's eight product gates, create a second customer verifier database, dispatch builds, publish/rollback, own key material or replace the existing product verifier UI.

This specialization is not yet ratified. Atlas currently maps the broad independent verification domain to this repository. Before the proposed service can be an authoritative source owner, Founder, Verification_Layer and the new verifier owner must agree on the scoped split and publish a current Atlas record. Until then:
- Verification_Layer remains authoritative for its current documented product/content scope;
- the new service is a Draft adapter only;
- Runtime's current Cloudflare verifier Worker remains transitional for existing staging evidence;
- no two services may issue conflicting ACCEPT decisions for the same contract.

## 4. Interface separation

The Execution Fabric attestation uses the separate INTEGRATION-STANDARDS execution-verifier-attestation schema, based on an in-toto Statement and SLSA Provenance predicate. This does not replace the current Verification_Layer receipt schema.

A consuming product can require both results:
- product evaluator: application/content/business acceptance;
- execution verifier: source/runner/permit provenance.

The overall release condition is the conjunction of the task's required independent results. Missing or inaccessible evidence remains UNKNOWN/INCONCLUSIVE. A product verifier receipt cannot be substituted for the execution verifier, nor vice versa.

## 5. Key custody and trust model

The new execution verifier must never store a private signing key in this repository or in Runtime as a long-lived local secret. NCSP is the sole central custody authority. Each role has a distinct NCSP key identity/audience; Runner cannot sign the verifier result. Key lifecycle, signing authorization, rotation, revoke and public verification key readback remain NCSP-owned.

This does not authorize migrating the existing product verifier's credentials or changing its production service. Any such change requires its own source-owned design and gates.

## 6. Source references

- [INTEGRATION-STANDARDS Execution Fabric Standard](https://github.com/Noetfield-Systems/INTEGRATION-STANDARDS/blob/main/docs/35-EXECUTION-FABRIC-STANDARD.md)
- [in-toto Attestation v1.2](https://github.com/in-toto/attestation/blob/main/spec/README.md)
- [SLSA Build Track](https://slsa.dev/spec/v1.2/build-track-basics)
- [NIST SSDF](https://csrc.nist.gov/Projects/ssdf/publications)

No SLSA level, independent production deployment or NCSP signing integration is claimed by this source-only document.
