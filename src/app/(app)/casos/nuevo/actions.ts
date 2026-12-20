'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { readCaseFields } from '@/lib/cases';
import { driveErrorMessage, driveErrorParam, isFolderUsedByOtherCase, validateFolderForSave } from '@/lib/case-drive';

export type CreateCaseState = { error: string | null };

export async function createCase(_prev: CreateCaseState, formData: FormData): Promise<CreateCaseState> {
  const me = await requireProfile();

  const parsed = readCaseFields(formData);
  if (!parsed.success) {
    const drive = parsed.error.issues.some((i) => i.path[0] === 'drive_folder_id');
    const title = parsed.error.issues.some((i) => i.path[0] === 'title');
    if (title) return { error: 'Ingresá un título (hasta 200 caracteres).' };
    if (drive) return { error: 'No reconocimos la carpeta de Drive. Pegá el link de la carpeta o su ID.' };
    return { error: 'Datos inválidos. Revisá el formulario.' };
  }
  const f = parsed.data;

  // Solo el superadmin vincula carpeta al crear (también lo exige el trigger de 003). La carpeta no puede
  // estar en otro caso y se valida contra Drive antes de crear (existe, es carpeta y la service account la ve).
  if (f.drive_folder_id) {
    if (me.role !== 'superadmin') return { error: driveErrorMessage('drive_denied') ?? 'No autorizado.' };
    const inUse = await isFolderUsedByOtherCase(f.drive_folder_id, null);
    if (inUse === null) return { error: 'No pudimos verificar la carpeta de Drive. Intentá de nuevo.' };
    if (inUse) return { error: driveErrorMessage('drive_in_use') ?? 'La carpeta ya está en uso.' };
    const driveError = await validateFolderForSave(f.drive_folder_id);
    if (driveError) return { error: driveErrorMessage(driveErrorParam(driveError)) ?? 'No pudimos validar la carpeta de Drive.' };
  }

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc('create_case', {
    p_title: f.title,
    p_case_number: f.case_number,
    p_court: f.court,
    p_client_name: f.client_name,
    p_description: f.description,
    p_drive_folder_id: f.drive_folder_id,
  });
  if (error || !id) {
    console.error('[casos] create_case fallo:', error?.message);
    if (error?.code === '23505') return { error: driveErrorMessage('drive_in_use') ?? 'La carpeta ya está en uso.' };
    if (error?.code === '42501' && error.message.includes('carpeta de Drive')) {
      return { error: driveErrorMessage('drive_denied') ?? 'No autorizado.' };
    }
    return { error: 'No pudimos crear el caso. Intentá de nuevo.' };
  }

  revalidatePath('/casos');
  redirect(`/casos/${id}`);
}
