import { NextResponse } from 'next/server';
import { config, supabase } from '@/lib/supabase';
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token_hash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  if (
    config() &&
    token_hash &&
    (type === 'invite' || type === 'email' || type === 'magiclink')
  ) {
    const client = await supabase();
    const { error } = await client.auth.verifyOtp({ token_hash, type });
    if (!error)
      return new NextResponse(null, {
        status: 303,
        headers: { Location: '/' },
      });
  }
  return new NextResponse(null, {
    status: 303,
    headers: { Location: '/?auth=expired' },
  });
}
