'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireProfile, requireSuperadmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { caseStatusSchema, readCaseFields } from '@/lib/cases';
import { driveErrorParam, isFolderUsedByOtherCase, validateFolderForSave } from '@/lib/case-drive';

// Resultado por redirect (?ok= / ?error=) a la pestaña Resumen del caso.

const idSchema = z.uuid();

function back(caseId: string, kind: 'ok' | 'error', code: string): never {
  revalidatePath(`/casos/${caseId}`);
  revalidatePath('/casos');
  redirect(`/casos/${caseId}?${kind}=${code}`);
}

export async function updateCase(formData: FormData) {
  const me = await requireProfile();
  const id = idSchema.safeParse(formData.get('id'));
  if (!id.success) redirect('/casos');

  const parsed = readCaseFields(formData);
  if (!parsed.success) {
    back(id.data, 'error', parsed.error.issues.some((i) => i.path[0] === 'drive_folder_id') ? 'drive' : 'invalid');
  }

  const supabase = await createClient();
  const { data: current } = await supabase.from('cases').select('drive_folder_id').eq('id', id.data).maybeSingle();
  if (!current) back(id.data, 'error', 'denied');

  // El form de los abogados no manda el campo: sin campo => la carpeta no se toca.
  const { drive_folder_id: newFolder, ...rest } = parsed.data;
  const folderChanged = formData.has('drive_folder_id') && newFolder !== current.drive_folder_id;

  // Solo el superadmin vincula o cambia la carpeta (también lo exige el trigger de 003).
  if (folderChanged && me.role !== 'superadmin') back(id.data, 'error', 'drive_denied');

  // Carpeta nueva: no puede estar en otro caso y se valida contra Drive (vacío => null, sin validar).
  if (folderChanged && newFolder) {
    const inUse = await isFolderUsedByOtherCase(newFolder, id.data);
    if (inUse === null) back(id.data, 'error', 'server');
    if (inUse) back(id.data, 'error', 'drive_in_use');
    const driveError = await validateFolderForSave(newFolder);
    if (driveError) back(id.data, 'error', driveErrorParam(driveError));
  }

  const changes = folderChanged ? { ...rest, drive_folder_id: newFolder } : rest;
  const { data, error } = await supabase.from('cases').update(changes).eq('id', id.data).select('id');
  if (error) {
    console.error('[casos] update fallo:', error.message);
    if (error.code === '23505') back(id.data, 'error', 'drive_in_use');
    if (error.code === '42501' && error.message.includes('carpeta de Drive')) back(id.data, 'error', 'drive_denied');
    back(id.data, 'error', 'server');
  }
  if (!data || data.length === 0) back(id.data, 'error', 'denied');
  back(id.data, 'ok', 'saved');
}

export async function setCaseStatus(formData: FormData) {
  await requireProfile();
  const id = idSchema.safeParse(formData.get('id'));
  const status = caseStatusSchema.safeParse(formData.get('status'));
  if (!id.success) redirect('/casos');
  if (!status.success) back(id.data, 'error', 'invalid');

  const supabase = await createClient();
  const { data, error } = await supabase.from('cases').update({ status: status.data }).eq('id', id.data).select('id');
  if (error) {
    console.error('[casos] cambiar estado fallo:', error.message);
    back(id.data, 'error', 'server');
  }
  if (!data || data.length === 0) back(id.data, 'error', 'denied');
  back(id.data, 'ok', `status_${status.data}`);
}

const memberSchema = z.object({ case_id: z.uuid(), user_id: z.uuid() });

function readMember(formData: FormData) {
  return memberSchema.safeParse({ case_id: formData.get('id'), user_id: formData.get('user_id') });
}

export async function addMember(formData: FormData) {
  await requireSuperadmin();
  const m = readMember(formData);
  if (!m.success) redirect('/casos');

  const supabase = await createClient();
  const { data: target } = await supabase
    .from('profiles')
    .select('id, active')
    .eq('id', m.data.user_id)
    .maybeSingle();
  if (!target || !target.active) back(m.data.case_id, 'error', 'member_invalid');

  const { error } = await supabase.from('case_members').insert({ case_id: m.data.case_id, user_id: m.data.user_id });
  if (error) {
    console.error('[casos] agregar miembro fallo:', error.message);
    back(m.data.case_id, 'error', error.code === '23505' ? 'member_exists' : 'server');
  }
  back(m.data.case_id, 'ok', 'member_added');
}

export async function removeMember(formData: FormData) {
  await requireSuperadmin();
  const m = readMember(formData);
  if (!m.success) redirect('/casos');

  const supabase = await createClient();
  const { error } = await supabase
    .from('case_members')
    .delete()
    .eq('case_id', m.data.case_id)
    .eq('user_id', m.data.user_id);
  if (error) {
    console.error('[casos] quitar miembro fallo:', error.message);
    back(m.data.case_id, 'error', 'server');
  }
  back(m.data.case_id, 'ok', 'member_removed');
}

/** Marca (make=true) o desmarca (make=false) al responsable. Un solo responsable por caso. */
export async function setResponsable(formData: FormData) {
  await requireSuperadmin();
  const m = readMember(formData);
  const make = formData.get('make');
  if (!m.success || (make !== 'true' && make !== 'false')) redirect('/casos');
  const { case_id, user_id } = m.data;

  const supabase = await createClient();

  // Primero se limpia el anterior para no chocar con el índice único case_one_responsable.
  const { data: prev, error: prevError } = await supabase
    .from('case_members')
    .select('user_id')
    .eq('case_id', case_id)
    .eq('is_responsable', true);
  if (prevError) {
    console.error('[casos] leer responsable fallo:', prevError.message);
    back(case_id, 'error', 'server');
  }

  if (make === 'false') {
    const { error } = await supabase
      .from('case_members')
      .update({ is_responsable: false })
      .eq('case_id', case_id)
      .eq('user_id', user_id);
    if (error) {
      console.error('[casos] quitar responsable fallo:', error.message);
      back(case_id, 'error', 'server');
    }
    back(case_id, 'ok', 'responsable_cleared');
  }

  const { error: clearError } = await supabase
    .from('case_members')
    .update({ is_responsable: false })
    .eq('case_id', case_id)
    .eq('is_responsable', true);
  if (clearError) {
    console.error('[casos] limpiar responsable fallo:', clearError.message);
    back(case_id, 'error', 'server');
  }

  const { data, error } = await supabase
    .from('case_members')
    .update({ is_responsable: true })
    .eq('case_id', case_id)
    .eq('user_id', user_id)
    .select('user_id');
  if (error || !data || data.length === 0) {
    if (error) console.error('[casos] marcar responsable fallo:', error.message);
    // Mejor esfuerzo: restituir al responsable anterior.
    const prevId = prev?.[0]?.user_id;
    if (prevId) {
      await supabase.from('case_members').update({ is_responsable: true }).eq('case_id', case_id).eq('user_id', prevId);
    }
    back(case_id, 'error', error ? 'server' : 'member_invalid');
  }
  back(case_id, 'ok', 'responsable_set');
}
