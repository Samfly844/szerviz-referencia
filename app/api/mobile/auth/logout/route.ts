import { NextRequest, NextResponse } from 'next/server'
import { revokeApiToken } from '@/lib/apiTokens'
import { mobileCors } from '@/lib/mobileCors'

export const dynamic = 'force-dynamic'

function cors(res: NextResponse, req: NextRequest): NextResponse {
  return mobileCors(res, req.headers.get('origin'), 'POST, OPTIONS')
}

export async function OPTIONS(req: NextRequest) {
  return cors(new NextResponse(null, { status: 204 }), req)
}

// A bemutatott token visszavonása (egy eszköz kijelentkeztetése).
export async function POST(req: NextRequest) {
  const token = req.headers.get('x-api-key')
  if (token) await revokeApiToken(token)
  return cors(NextResponse.json({ ok: true }), req)
}
