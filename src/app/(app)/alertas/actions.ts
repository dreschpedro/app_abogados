'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { alertErrorMessage, readAlertFields, statusSchema } from '@/lib/alerts';

export type AlertFormState = { error: string | null };

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** El responsable debe ser un usuario activo: miembro del caso si hay caso; visible por RLS si no. */
async function isValidResponsible(supabase: Supabase, caseId: string | null, userId: string): Promise<boolean> {
  if (caseId) {
    const { data } = await supabase
      .from('case_members')
      .select('user_id, profiles(active)')
      .eq('case_id', caseId)
      .eq('user_id', userId)
      .maybeSingle();
    return Boolean(data?.profiles?.active);
  }
  const { data } = await supabase.from('profiles').select('id, active').eq('id', userId).maybeSingle();
  return Boolean(data?.active);
}

function refresh(id?: string) {
  revalidatePath('/alertas');
  if (id) revalidatePath(`/alertas/${id}`);
  revalidatePath('/casos/[id]', 'page');
}

export async function createAlert(_prev: AlertFormState, formData: FormData): Promise<AlertFormState> {
  const me = await requireProfile();

  const parsed = readAlertFields(formData);
  if (!parsed.success) return { error: alertErrorMessage(parsed.error.issues.map((i) => i.path[0] ?? '')) };
  const f = parsed.data;

  const supabase = await createClient();

  if (f.case_id) {
    const { data: c } = await supabase.from('cases').select('id').eq('id', f.case_id).maybeSingle();
    if (!c) return { error: 'No podés crear alertas en ese caso.' };
  }
  if (f.responsible_id && !(await isValidResponsible(supabase, f.case_id, f.responsible_id))) {
    return { error: 'El responsable elegido no es válido para este caso.' };
  }

  const { data, error } = await supabase
    .from('alerts')
    .insert({ ...f, created_by: me.id })
    .select('id')
    .single();
  if (error || !data) {
    console.error('[alertas] crear fallo:', error?.message);
    return { error: 'No pudimos crear la alerta. Intentá de nuevo.' };
  }

  refresh(data.id);
  redirect(`/alertas/${data.id}?ok=created`);
}

/** Edita una alerta. El caso no se puede cambiar (se ignora `case_id` del formulario). */
export async function updateAlert(_prev: AlertFormState, formData: FormData): Promise<AlertFormState> {
  await requireProfile();

  const id = z.uuid().safeParse(formData.get('id'));
  if (!id.success) redirect('/alertas');

  const parsed = readAlertFields(formData);
  if (!parsed.success) return { error: alertErrorMessage(parsed.error.issues.map((i) => i.path[0] ?? '')) };
  const f = { ...parsed.data, case_id: undefined };

  const supabase = await createClient();
  const { data: current } = await supabase.from('alerts').select('case_id, responsible_id').eq('id', id.data).maybeSingle();
  if (!current) return { error: 'No se encontró la alerta o no tenés permiso para editarla.' };

  // Si el responsable no cambió no se revalida (RLS podría no dejar verlo).
  if (
    f.responsible_id &&
    f.responsible_id !== current.responsible_id &&
    !(await isValidResponsible(supabase, current.case_id, f.responsible_id))
  ) {
    return { error: 'El responsable elegido no es válido para este caso.' };
  }

  const { data, error } = await supabase.from('alerts').update(f).eq('id', id.data).select('id');
  if (error) {
    console.error('[alertas] editar fallo:', error.message);
    return { error: 'No pudimos guardar los cambios. Intentá de nuevo.' };
  }
  if (!data || data.length === 0) return { error: 'No tenés permiso para editar esta alerta.' };

  refresh(id.data);
  redirect(`/alertas/${id.data}?ok=saved`);
}

/** Cambia el estado (cumplida / cancelada / pendiente = reabrir). Los recordatorios los regenera un trigger. */
export async function setAlertStatus(formData: FormData) {
  await requireProfile();
  const id = z.uuid().safeParse(formData.get('id'));
  const status = statusSchema.safeParse(formData.get('status'));
  if (!id.success) redirect('/alertas');
  if (!status.success) redirect(`/alertas/${id.data}?error=invalid`);

  const supabase = await createClient();
  const { data, error } = await supabase.from('alerts').update({ status: status.data }).eq('id', id.data).select('id');
  if (error) {
    console.error('[alertas] cambiar estado fallo:', error.message);
    redirect(`/alertas/${id.data}?error=server`);
  }
  if (!data || data.length === 0) redirect(`/alertas/${id.data}?error=denied`);

  refresh(id.data);
  redirect(`/alertas/${id.data}?ok=status_${status.data}`);
}
