'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth/current';
import { createClient } from '@/lib/supabase/server';

export async function deleteFeedbackAction(form: FormData): Promise<void> {
  await requireAdmin();
  await (await createClient()).from('feedback').delete().eq('id', Number(form.get('id')));
  revalidatePath('/admin/feedback');
}
