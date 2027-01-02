# Independent source review of Verification_Layer #10 / draft PR #16

**Verdict:** pinned PR head FAILS four missing-evidence cases; the exact two-file correction passes focused source fixtures. Partial source review only. Issue #10 remains OPEN. No native signer, durable DB, provider, live Studio, production or full regression/CI claim.

- Existing open issue https://github.com/Noetfield-Systems/Verification_Layer/issues/10 and draft https://github.com/Noetfield-Systems/Verification_Layer/pull/16.
- Exact candidate `0640ee461dab958de0dbe78cf2a2bcaafb37c681`; recorded base `64c1c98f21a31e22029756cd430bdf6826903809`; public main at inspection `596e7bb10785e42934346645eb66d368869f4df9` (one AGENTS.md change, no equivalent implementation). The prior #14 tenant-token fix is not repeated.
- Downloaded evidence archive SHA-256 `48efe99349581cfa47bc2911c1b6ce2eabf2508f3c7ef5fad084593025415f5e`; 14/14 manifest checks passed. Independently retrieved all five exact public Git blobs from the pin, verified Git blob SHA-1 and SHA-256 against the evidence. Patch SHA-256 `7d25ff9b484061a49683aedab7ae123edab12bd3ce31c4beea7d9a6ab1ff3b76`.
- Independently reproduced in a separate clean Linux x86_64 cloud workspace using Bun `1.3.0+b0a6feca5`, npm runtime archive SHA-256 `01efb84b482854c32a54a74edbee77fe3b9fbea82934b7949048bd53402bfe79`, SHA-512 matched official package metadata. No project dependency install required. Ran only `env -i PATH=<pinned-bun-bin>:/usr/bin:/bin bun test tests/native-coding-review.test.ts`. The old PostgreSQL test returns before DB access with empty environment, excluded from all source counts (never counted as test success).
- Candidate original: 5/5 source tests, 75 assertions, exit 0. Diagnostic: empty/whitespace/sparse check produced verified=true and one mock write; missing run ID caused JSON parse error after one mock write.
- Candidate expanded: 17 passing / 4 failing (exit 1, 105 assertions). Patch-only: 9/9 (83 assertions). Identical expanded tests after patch: **21/21** (exit 0, 109 assertions), `cmp` exact expanded test bytes, every four focused regression rejects with NATIVE_REVIEW_CHECK_MISMATCH and zero mock writes.
- Corrected source SHA256 `7b2019dc376a1643afd263356db57bdbec4fc28e3d40294271db68792d7c5fc8`; corrected regression test SHA256 `cda4092a670b1577c9f0a0d358d050db1a548e83be3e7f7a0e8ab84977c2d3bc`. Expanded test SHA256 `d5249af73095885c3f6d0b1da4b48565b57c9e515a36c0c632852ad604f574cc`.

The correction iterates the pinned required-check list rather than a possibly sparse source array; requires an actual string run ID and nonblank log, whose original bytes are still digest-checked. Existing review-only/non-deployment boundaries preserved. Additional negative evidence: repository/base/head mismatch, missing/extra/renamed file, raw base change, altered content with valid new Git blob ID, wrong artifact digest/Git blob, foreign tenant read, zero passing tests; separate standalone patchDigest remains unsupported in v1 and is rejected as unknown request field. Completeness of the real Git delta depends on the future trusted independent source port. All verification observed here was public source/in-memory fixtures. Cost UNKNOWN; no paid fallback, database, signer, provider, deployment, workflow invocation, merge or production action was performed.

## Additional exact source-only fixtures for replay

To reproduce the expanded before/after tests in isolated copies, append the following regression block and sidecar to original candidate tests; on the corrected tree the regression block is already included, append only the sidecar. Run the exact empty-env pinned Bun command above. Do not set NATIVE_CODING_REVIEW_TEST_DB.

Regression block:

```ts
for (const [label, check] of [
  ['missing run ID', {...source.checks[0], runId: undefined}],
  ['empty test log', {...source.checks[0], log: '', logDigest: digest('')}],
  ['blank test log', {...source.checks[0], log: '  ', logDigest: digest('  ')}],
] as const) {
  test(`reject incomplete check evidence: ${label}`, async () => {
    const checks = [check] as IndependentSource['checks']
    const f = fixture({source: {...source, checks}})
    await expect(f.service.review(request, identity)).rejects.toThrow('NATIVE_REVIEW_CHECK_MISMATCH')
    expect(f.writes()).toBe(0)
  })
}

test('reject a missing required check in a sparse source array', async () => {
  const f = fixture({source: {...source, checks: new Array(1)}})
  await expect(f.service.review(request, identity)).rejects.toThrow('NATIVE_REVIEW_CHECK_MISMATCH')
  expect(f.writes()).toBe(0)
})
```

Additional negative sidecar:

```ts
console.log('Fixture manifest', request.artifactManifestDigest)
const altered = head + '// changed after approval\n'
for (const [label, change] of Object.entries({
  repository: {repository: request.repository + '-other'},
  base: {baseSha: 'e'.repeat(40)},
  missingFile: {files: []},
  extraFile: {files: [...files, {...files[0], path: 'src/z.ts'}]},
  wrongPath: {files: [{...files[0], path: 'src/other.ts'}]},
  rawBase: {files: [{...files[0], baseText: base + '\n'}]},
  changedPatchWithValidBlob: {files: [{...files[0], headText: altered, headBlobSha: blob(altered)}]},
})) {
  test('source mismatch: ' + label, async () => {
    const f = fixture({source: {...source, ...change}})
    await expect(f.service.review(request, identity)).rejects.toThrow('NATIVE_REVIEW_SOURCE_MISMATCH')
    expect(f.writes()).toBe(0)
  })
}

test('wrong authorized artifact digest', async () => {
  const changed = {...request, artifactManifestDigest: digest('other')}
  const f = fixture({grant: {...grant, requestDigest: nativeReviewRequestDigest(changed)}})
  await expect(f.service.review(changed, identity)).rejects.toThrow('NATIVE_REVIEW_SOURCE_MISMATCH')
  expect(f.reads()).toBe(1)
  expect(f.writes()).toBe(0)
})

test('wrong raw blob ID even when manifest matches', async () => {
  const badFiles = [{...files[0], headBlobSha: 'f'.repeat(40)}]
  const changed = {...request, artifactManifestDigest: nativeReviewManifestDigest(badFiles)}
  const f = fixture({grant: {...grant, requestDigest: nativeReviewRequestDigest(changed)}, source: {...source, files: badFiles}})
  await expect(f.service.review(changed, identity)).rejects.toThrow('NATIVE_REVIEW_SOURCE_MISMATCH')
  expect(f.writes()).toBe(0)
})

test('standalone patch digest is outside v1 schema', async () => {
  const f = fixture()
  await expect(f.service.review({...request, patchDigest: digest('other')}, identity)).rejects.toThrow('NATIVE_REVIEW_INVALID_REQUEST')
  expect(f.reads()).toBe(0)
  expect(f.writes()).toBe(0)
})

test('foreign tenant cannot read a populated receipt', async () => {
  const f = fixture()
  await f.service.review(request, identity)
  await expect(f.service.read(request, {...identity, tenantId: 'foreign'})).rejects.toThrow('NATIVE_REVIEW_OWNER_SCOPE_DENIED')
  expect(f.writes()).toBe(1)
})

test('zero passing tests cannot verify', async () => {
  const f = fixture({source: {...source, checks: [{...source.checks[0], passed: 0}]}})
  const {receipt} = await f.service.review(request, identity)
  expect(receipt.verified).toBe(false)
  expect(receipt.checks[0].accepted).toBe(false)
})
```

Next: owner reviews this source-only branch, reconciles exact PR #16 through approved no-Action source path, separately resolves standalone patch digest (if required), source/evaluator/permit/lease owner and native signing/custody, durable independent receipt and actual Studio verification. No issue closure or automatic acceptance from source tests.