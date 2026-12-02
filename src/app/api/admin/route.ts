import { NextResponse } from 'next/server';
import {
  ADMIN_COOKIE,
  ADMIN_SESSION_SECONDS,
  checkPassword,
  createAdminToken,
  isAdminConfigured,
  isAdminRequest,
} from '@/lib/adminAuth';

export const dynamic = 'force-dynamic';

// GET /api/admin -> is this browser unlocked as admin?
export async function GET(request: Request) {
  return NextResponse.json({ configured: isAdminConfigured(), isAdmin: isAdminRequest(request) });
}

// POST /api/admin { password } -> unlock admin mode for this browser
export async function POST(request: Request) {
  if (!isAdminConfigured()) {
    return NextResponse.json(
      { error: 'Admin password is not set on the server (ADMIN_PASSWORD in .env.local).' },
      { status: 503 }
    );
  }
  const body = await request.json().catch(() => ({}));
  if (!checkPassword(body?.password)) {
    // Small delay to slow down guessing.
    await new Promise(r => setTimeout(r, 750));
    return NextResponse.json({ error: 'Wrong password' }, { status: 401 });
  }
  const res = NextResponse.json({ isAdmin: true });
  res.cookies.set(ADMIN_COOKIE, createAdminToken(), {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: ADMIN_SESSION_SECONDS,
  });
  return res;
}

// DELETE /api/admin -> lock again
export async function DELETE() {
  const res = NextResponse.json({ isAdmin: false });
  res.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, sameSite: 'strict', path: '/', maxAge: 0 });
  return res;
}
