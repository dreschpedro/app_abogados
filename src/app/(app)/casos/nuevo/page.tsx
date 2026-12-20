import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { requireProfile } from '@/lib/auth';
import { NuevoCasoForm } from './nuevo-form';

export const metadata: Metadata = { title: 'Nuevo caso' };

export default async function NuevoCasoPage() {
  const me = await requireProfile();
  return (
    <section className="max-w-3xl">
      <Link href="/casos" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" /> Casos
      </Link>
      <h1 className="page-title mt-2">Nuevo caso</h1>
      <p className="mt-1 text-sm text-muted">Quedás como miembro del caso al crearlo.</p>
      <NuevoCasoForm canLinkDrive={me.role === 'superadmin'} />
    </section>
  );
}
