'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { config, supabase } from '@/lib/supabase';
export async function signIn(form: FormData) {
  const email = z.email().safeParse(form.get('email'));
  const password = z.string().min(1).max(256).safeParse(form.get('password'));
  if (!config() || !email.success || !password.success)
    redirect('/?auth=invalid');

  const client = await supabase();
  const { error } = await client.auth.signInWithPassword({
    email: email.data,
    password: password.data,
  });
  if (error) redirect('/?auth=invalid');
  redirect('/');
}
export async function signOut() {
  const client = await supabase();
  await client.auth.signOut();
  redirect('/');
}
