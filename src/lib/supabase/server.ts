import crypto from 'crypto';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { User, SupabaseClient } from '@supabase/supabase-js';

function verifyMiddlewareUser(request?: Request): User | null {
  if (!request) return null;
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!secret) return null;

  const uid = request.headers.get('x-sp-auth-uid');
  const email = request.headers.get('x-sp-auth-email') || '';
  const expStr = request.headers.get('x-sp-auth-exp');
  const sig = request.headers.get('x-sp-auth-sig');
  if (!uid || !expStr || !sig) return null;

  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || exp > Date.now() + 10000) {
    return null;
  }

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(`${uid}:${email}:${expStr}`)
    .digest('hex');

  if (sig.length !== expectedHex.length) return null;
  try {
    const valid = crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expectedHex, 'hex'));
    if (!valid) return null;
    return {
      id: uid,
      email: email || undefined,
      app_metadata: {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '',
    } as User;
  } catch {
    return null;
  }
}

export async function createClient(token?: string) {
  const cookieStore = await cookies();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Missing Supabase URL or Publishable Key in server environment');
  }

  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            const { domain: _omitDomain, ...safeOptions } = options || {};
            cookieStore.set(name, value, {
              ...safeOptions,
              path: safeOptions?.path || '/',
              sameSite: (safeOptions?.sameSite as 'lax' | 'strict' | 'none') || 'lax',
              secure: process.env.NODE_ENV === 'production' ? true : safeOptions?.secure,
            });
          });
        } catch {
          // Can be safely ignored if middleware handles session refreshes
        }
      },
    },
    global: token
      ? {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      : undefined,
  });
}

/**
 * Robust helper to extract authenticated Supabase client and User
 * from either incoming Authorization: Bearer <token> or SSR cookies.
 */
export async function getSessionUser(request?: Request): Promise<{
  supabase: SupabaseClient;
  user: User | null;
}> {
  let token: string | undefined;
  if (request) {
    const authHeader = request.headers.get('authorization') || '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    }
  }

  const supabase = await createClient(token);
  const mwUser = verifyMiddlewareUser(request);
  if (mwUser) {
    return { supabase, user: mwUser };
  }

  let user: User | null = null;

  if (token) {
    try {
      const { data: tokenData } = await supabase.auth.getUser(token);
      if (tokenData?.user) {
        user = tokenData.user;
      }
    } catch (_) {}
  }

  if (!user) {
    try {
      const { data: cookieData } = await supabase.auth.getUser();
      if (cookieData?.user) {
        user = cookieData.user;
      }
    } catch (_) {}
  }

  return { supabase, user };
}
