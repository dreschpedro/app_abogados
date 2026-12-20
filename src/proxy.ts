import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { publicEnv } from '@/lib/env';
import type { Database } from '@/lib/db-types';

// Rutas que no exigen sesion: /login, /auth/*, /api/cron/* y /api/telegram/webhook.
function isPublic(pathname: string) {
  return (
    pathname === '/login' ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/api/cron/') ||
    pathname === '/api/telegram/webhook'
  );
}

// Rutas que se autentican por su cuenta (secreto propio): no tocar la sesion.
function skipsSession(pathname: string) {
  return pathname.startsWith('/api/cron/') || pathname === '/api/telegram/webhook';
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (skipsSession(pathname)) return NextResponse.next({ request });

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(publicEnv.supabaseUrl(), publicEnv.supabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // Refresca la sesion (no ejecutar logica entre createServerClient y getClaims).
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = '';
    const redirect = NextResponse.redirect(url);
    // Conserva las cookies de sesion refrescadas o eliminadas.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  if (!userId) {
    if (isPublic(pathname)) return response;
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }
    return redirectTo('/login');
  }

  // Usuario con sesion: si su perfil esta desactivado, se cierra la sesion.
  if (!pathname.startsWith('/auth/')) {
    const { data: profile } = await supabase.from('profiles').select('active').eq('id', userId).maybeSingle();
    if (!profile || !profile.active) {
      await supabase.auth.signOut();
      if (pathname === '/login') return response;
      const url = request.nextUrl.clone();
      url.pathname = '/login';
      url.search = '?error=inactive';
      const redirect = NextResponse.redirect(url);
      response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
      return redirect;
    }
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
