'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { driveErrorParam, resolveCaseFile } from '@/lib/case-drive';
import { DriveError, isValidDriveId } from '@/lib/drive';

// Resultado por redirect (?ok= / ?error=) a la pestaña desde la que se envió el formulario.

type ReturnTo = { tab: 'notas' | 'archivos'; folder: string | null };

function readReturnTo(formData: FormData): ReturnTo {
  const tab = formData.get('return_tab') === 'archivos' ? 'archivos' : 'notas';
  const folder = formData.get('return_folder');
  return { tab, folder: tab === 'archivos' && isValidDriveId(folder) ? folder : null };
}

function back(caseId: string, to: ReturnTo, kind: 'ok' | 'error', code: string): never {
  revalidatePath(`/casos/${caseId}`);
  const qs = new URLSearchParams({ tab: to.tab });
  if (to.folder) qs.set('folder', to.folder);
  qs.set(kind, code);
  redirect(`/casos/${caseId}?${qs.toString()}`);
}

const noteSchema = z.object({
  case_id: z.uuid(),
  body: z.string().trim().min(1).max(5000),
  drive_file_id: z
    .string()
    .trim()
    .transform((v) => (v === '' ? null : v)),
});

export async function addNote(formData: FormData) {
  await requireProfile();
  const caseId = z.uuid().safeParse(formData.get('case_id'));
  if (!caseId.success) redirect('/casos');
  const to = readReturnTo(formData);

  const parsed = noteSchema.safeParse({
    case_id: caseId.data,
    body: formData.get('body') ?? '',
    drive_file_id: formData.get('drive_file_id') ?? '',
  });
  if (!parsed.success) back(caseId.data, to, 'error', 'note_invalid');
  const { body, drive_file_id } = parsed.data;

  // Nota sobre un archivo: el ID que manda el cliente pasa por el guard (dentro de la raíz del caso)
  // y el nombre se toma de Drive, no del formulario.
  let fileName: string | null = null;
  if (drive_file_id) {
    if (!isValidDriveId(drive_file_id)) back(caseId.data, to, 'error', 'note_file');
    let file;
    try {
      file = await resolveCaseFile(caseId.data, drive_file_id);
    } catch (e) {
      if (e instanceof DriveError) {
        if (e.code === 'not_configured') console.error('[drive]', e.message);
        back(caseId.data, to, 'error', driveErrorParam(e.code));
      }
      throw e;
    }
    if (!file) back(caseId.data, to, 'error', 'note_file');
    fileName = file.name.slice(0, 500);
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from('case_notes')
    .insert({ case_id: caseId.data, body, drive_file_id, drive_file_name: fileName });
  if (error) {
    console.error('[notas] alta fallo:', error.code, error.message);
    back(caseId.data, to, 'error', error.code === '42501' ? 'note_denied' : 'server');
  }
  back(caseId.data, to, 'ok', 'note_added');
}

export async function deleteNote(formData: FormData) {
  const me = await requireProfile();
  const ids = z.object({ case_id: z.uuid(), note_id: z.uuid() }).safeParse({
    case_id: formData.get('case_id'),
    note_id: formData.get('note_id'),
  });
  if (!ids.success) redirect('/casos');
  const { case_id, note_id } = ids.data;
  const to = readReturnTo(formData);

  const supabase = await createClient();
  const { data: note } = await supabase
    .from('case_notes')
    .select('id, author_id')
    .eq('id', note_id)
    .eq('case_id', case_id)
    .maybeSingle();
  if (!note) back(case_id, to, 'error', 'note_missing');
  // Además de RLS: solo el autor o un superadmin.
  if (note.author_id !== me.id && me.role !== 'superadmin') back(case_id, to, 'error', 'note_denied');

  const { data, error } = await supabase.from('case_notes').delete().eq('id', note_id).select('id');
  if (error) {
    console.error('[notas] borrar fallo:', error.message);
    back(case_id, to, 'error', 'server');
  }
  if (!data || data.length === 0) back(case_id, to, 'error', 'note_denied');
  back(case_id, to, 'ok', 'note_deleted');
}
