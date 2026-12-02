import { NextResponse } from 'next/server';
import { isAdminRequest } from '@/lib/adminAuth';

/** Returns a 401 response when the request is not from an unlocked admin browser. */
export function requireAdmin(request: Request): NextResponse | null {
  if (isAdminRequest(request)) return null;
  return NextResponse.json({ error: 'Admin password required' }, { status: 401 });
}

export function errorResponse(error: unknown, status = 500): NextResponse {
  const message = error instanceof Error ? error.message : String(error);
  return NextResponse.json({ error: message }, { status });
}
