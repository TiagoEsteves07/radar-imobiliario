'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { config, supabase } from '@/lib/supabase';
export async function signIn(form: FormData) {
  const email = z.email().safeParse(form.get('email'));
  if (config() && email.success) {
    const client = await supabase();
    await client.auth.signInWithOtp({
      email: email.data,
      options: { shouldCreateUser: false },
    });
  }
  redirect('/?auth=sent');
}
export async function signOut() {
  const client = await supabase();
  await client.auth.signOut();
  redirect('/');
}
