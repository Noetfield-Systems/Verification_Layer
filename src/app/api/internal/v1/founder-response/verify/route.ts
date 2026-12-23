import { createHmac } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireSinaOperator } from '@/lib/sina-auth'
import { verifyFounderResponseCandidate } from '@/lib/engine/founder-response-integrity'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const unauthorized = requireSinaOperator(req)
  if (unauthorized) return unauthorized

  const signingSecret = process.env.NOETFIELD_VERIFIER_SECRET
  const expectedPolicySha256 = process.env.NOETFIELD_FOUNDER_EXPERIENCE_POLICY_SHA256
  if (!signingSecret || signingSecret.length < 32) {
    return NextResponse.json({ error: { code: 'verifier_secret_missing' } }, { status: 503 })
  }
  if (!expectedPolicySha256 || !/^[a-f0-9]{64}$/.test(expectedPolicySha256)) {
    return NextResponse.json({ error: { code: 'founder_experience_policy_pin_missing' } }, { status: 503 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: { code: 'invalid_json' } }, { status: 400 })
  }

  let result
  try {
    result = verifyFounderResponseCandidate(body, expectedPolicySha256)
  } catch (error) {
    return NextResponse.json({
      error: { code: 'invalid_response_candidate', message: error instanceof Error ? error.message : 'invalid candidate' },
    }, { status: 422 })
  }

  const canonical = JSON.stringify(result)
  const signature = createHmac('sha256', signingSecret).update(canonical, 'utf8').digest('hex')
  const receipt = {
    ...result,
    receipt_signature: signature,
    signature_algorithm: 'HMAC-SHA256',
    signer: 'NOETFIELD_INDEPENDENT_VERIFIER',
  }

  await db.auditLog.create({
    data: {
      actorName: 'sina-founder-os:response-integrity',
      action: 'founder.response.integrity',
      details: JSON.stringify(receipt),
    },
  })

  return NextResponse.json({ receipt }, { status: result.status === 'PROCESS_INTEGRITY_FAIL' ? 422 : 200 })
}
