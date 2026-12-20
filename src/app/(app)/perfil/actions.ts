'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';

const schema = z.object({
  full_name: z.string().trim().max(120, 'El nombre es demasiado largo.'),
});

export async function updateProfile(formData: FormData) {
  const profile = await requireProfile();

  const parsed = schema.safeParse({ full_name: formData.get('full_name') ?? '' });
  if (!parsed.success) {
    redirect('/perfil?status=invalid');
  }

  // El rol authenticated solo puede actualizar full_name, notify_email y notify_telegram.
  const supabase = await createClient();
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: parsed.data.full_name || null,
      notify_email: formData.get('notify_email') === 'on',
      notify_telegram: formData.get('notify_telegram') === 'on',
    })
    .eq('id', profile.id);

  if (error) {
    console.error('[perfil] update fallo:', error.message);
    redirect('/perfil?status=error');
  }

  revalidatePath('/', 'layout');
  redirect('/perfil?status=ok');
}
