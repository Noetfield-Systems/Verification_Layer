import { test, expect } from 'bun:test'
import { runVerification, verifyReceiptSignature } from '../src/lib/engine/verify'
import { verifyDeployToken } from '../src/lib/engine/token'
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
