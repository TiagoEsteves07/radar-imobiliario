import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
export function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}
export async function supabase() {
  const settings = config();
  if (!settings) throw new Error('Supabase por configurar.');
  const jar = await cookies();
  return createServerClient(settings.url, settings.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        try {
          for (const { name, value, options } of values)
            jar.set(name, value, options);
        } catch {
          /* Proxy refreshes cookies for Server Components. */
        }
      },
    },
  });
}
