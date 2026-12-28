import { test, expect } from 'bun:test'
import { runVerification, verifyReceiptSignature } from '../src/lib/engine/verify'
import { verifyDeployToken, issueDeployToken } from '../src/lib/engine/token'
import { POLICY_HASH } from '../src/lib/engine/gates'

// MUSE-09 (issue #10): deploy tokens must be bound to the issuing
// project/tenant, not only to the artifact hash, so a token issued to
// tenant A cannot be replayed in tenant B's project for the same artifact.
const secret = 'test-only-unique-secret-never-use-in-prod'
const issuedAtUnix = 1794200000
const deps = { expectedPolicyHash: POLICY_HASH, secret, costUsdPerVerify: 0.0008, issuedAtUnix }
const artifact =
  '// SPDX-License-Identifier: MIT\n// Copyright (c) Noetfield\nexport function hello(){return "ok"}\n'

test('same artifact, two tenants: token valid only for issuing project', () => {
  const a = runVerification({ artifact, artifactType: 'code', source: 'cursor', projectId: 'tenant-A' }, deps)
  const b = runVerification({ artifact, artifactType: 'code', source: 'cursor', projectId: 'tenant-B' }, deps)
  expect(a.verdict).toBe('pass')
  expect(a.artifactHash).toBe(b.artifactHash)
  expect(a.deployToken).not.toBeNull()
  expect(b.deployToken).not.toBeNull()
  expect(a.deployToken!.token).not.toBe(b.deployToken!.token)

  const own = verifyDeployToken(secret, a.deployToken!.token, a.artifactHash, issuedAtUnix + 60, 'tenant-A')
  expect(own.valid).toBe(true)

  // Cross-tenant replay: tenant A's token presented for tenant B.
  const replay = verifyDeployToken(secret, a.deployToken!.token, a.artifactHash, issuedAtUnix + 60, 'tenant-B')
  expect(replay.valid).toBe(false)
  expect(replay.signatureValid).toBe(false)
})

test('expired token replay is rejected even for the issuing project', () => {
  const a = runVerification({ artifact, artifactType: 'code', source: 'cursor', projectId: 'tenant-A' }, deps)
  const late = verifyDeployToken(
    secret, a.deployToken!.token, a.artifactHash, a.deployToken!.expiryUnix + 1, 'tenant-A',
  )
  expect(late.valid).toBe(false)
  expect(late.expired).toBe(true)
})

test('receipt signature: exact receipt verifies, tampered receipt fails', () => {
  const a = runVerification({ artifact, artifactType: 'code', source: 'cursor', projectId: 'tenant-A' }, deps)
  expect(verifyReceiptSignature(secret, a.receiptJson, a.receiptSignature)).toBe(true)
  const tampered = a.receiptJson.replace('tenant-A', 'tenant-B')
  expect(verifyReceiptSignature(secret, tampered, a.receiptSignature)).toBe(false)
  expect(verifyReceiptSignature(secret, a.receiptJson, '00')).toBe(false)
})


test('missing or invalid project identity never issues or validates a token', () => {
  const a = runVerification({ artifact, artifactType: 'code', source: 'cursor', projectId: 'tenant-A' }, deps)
  for (const projectId of [undefined, null, '', ' ', 'tenant|other', 'tenant-A\n', {}, 1, 'x'.repeat(129)]) {
    const value = projectId as unknown as string
    expect(issueDeployToken(secret, a.artifactHash, issuedAtUnix, value)).toBeNull()
    expect(verifyDeployToken(secret, a.deployToken!.token, a.artifactHash, issuedAtUnix + 1, value).valid).toBe(false)
    const denied = runVerification({ artifact, artifactType: 'code', source: 'cursor', projectId: value }, deps)
    expect(denied.verdict).toBe('fail')
    expect(denied.deployToken).toBeNull()
    expect(JSON.parse(denied.receiptJson).project_id).toBeNull()
  }
})

test('malformed tokens, artifact identity and expiry are structured rejects, never throws', () => {
  const a = runVerification({ artifact, artifactType: 'code', source: 'cursor', projectId: 'tenant-A' }, deps)
  const hex = '0'.repeat(64)
  for (const token of [null, undefined, {}, 42, [], '', 'x'.repeat(129),
    `nf_tok_1.9999999999999999.${hex}`, `nf_tok_1.8640000000001.${hex}`,
    `nf_tok_1.-1.${hex}`, `nf_tok_1.1e10.${hex}`, a.deployToken!.token + '\n']) {
    const result = verifyDeployToken(secret, token as unknown as string, a.artifactHash, issuedAtUnix, 'tenant-A')
    expect(result.valid).toBe(false)
    expect(result.signatureValid).toBe(false)
  }
  for (const invalidHash of ['', 'sha256:bad', a.artifactHash + '\n', {}]) {
    expect(verifyDeployToken(secret, a.deployToken!.token, invalidHash as string, issuedAtUnix, 'tenant-A').valid).toBe(false)
  }
  expect(issueDeployToken(secret, a.artifactHash, Number.MAX_SAFE_INTEGER, 'tenant-A')).toBeNull()
  expect(issueDeployToken(secret, a.artifactHash, 8_640_000_000_000, 'tenant-A')).toBeNull()
  expect(verifyDeployToken(secret, a.deployToken!.token, a.artifactHash, Number.NaN, 'tenant-A').valid).toBe(false)
  const expired = verifyDeployToken(secret, a.deployToken!.token, a.artifactHash, a.deployToken!.expiryUnix, 'tenant-A')
  expect(expired.valid).toBe(false)
  expect(expired.expired).toBe(true)
  expect(verifyDeployToken(secret, a.deployToken!.token, a.artifactHash, a.deployToken!.expiryUnix - 1, 'tenant-A').valid).toBe(true)
})

test('invalid receipt signature types do not throw; valid signature stays exact', () => {
  const a = runVerification({ artifact, artifactType: 'code', source: 'cursor', projectId: 'tenant-A' }, deps)
  for (const bad of [null, undefined, {}, 42, '', a.receiptSignature + '\n']) {
    expect(verifyReceiptSignature(secret, a.receiptJson, bad as unknown as string)).toBe(false)
  }
  expect(verifyReceiptSignature(secret, a.receiptJson, a.receiptSignature)).toBe(true)
})
