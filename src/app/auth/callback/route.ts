import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function toLogin(request: NextRequest, error: string) {
  const url = new URL('/login', request.url);
  url.searchParams.set('error', error);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const providerError = params.get('error');
  const code = params.get('code');

  if (providerError || !code) {
    // Con registros deshabilitados, Supabase devuelve error (p. ej. signup_disabled /
    // "Database error saving new user") cuando el email no existe en auth.users.
    const errorCode = params.get('error_code') ?? '';
    const description = (params.get('error_description') ?? '').toLowerCase();
    console.error('[auth] callback con error:', providerError, errorCode, description);
    const notEnabled =
      errorCode === 'signup_disabled' ||
      description.includes('signup') ||
      description.includes('signups') ||
      description.includes('database error saving new user') ||
      providerError === 'server_error';
    return toLogin(request, notEnabled ? 'not_enabled' : 'auth_failed');
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error('[auth] exchangeCodeForSession fallo:', error.message);
    const msg = error.message.toLowerCase();
    return toLogin(request, msg.includes('signup') || msg.includes('not allowed') ? 'not_enabled' : 'auth_failed');
  }

  // El perfil debe existir y estar activo.
  const { data: userData } = await supabase.auth.getUser();
  const { data: profile } = userData.user
    ? await supabase.from('profiles').select('active').eq('id', userData.user.id).maybeSingle()
    : { data: null };
  if (!profile?.active) {
    await supabase.auth.signOut();
    return toLogin(request, 'inactive');
  }

  return NextResponse.redirect(new URL('/', request.url));
}
