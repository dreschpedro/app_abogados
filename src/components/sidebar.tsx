'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BellRing,
  Briefcase,
  CalendarClock,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  UserCircle,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';

export type NavIcon = 'panel' | 'casos' | 'alertas' | 'perfil' | 'notificaciones' | 'usuarios';

export type NavItem = { href: string; label: string; icon: NavIcon };

const ICONS: Record<NavIcon, LucideIcon> = {
  panel: LayoutDashboard,
  casos: Briefcase,
  alertas: CalendarClock,
  perfil: UserCircle,
  notificaciones: BellRing,
  usuarios: Users,
};

type Props = {
  items: NavItem[];
  userName: string;
  userRole: string;
  signOutAction: () => Promise<void>;
};

export function Sidebar({ items, userName, userRole, signOutAction }: Props) {
  const pathname = usePathname();
  // El menu movil se guarda con la ruta en la que se abrio: al navegar se considera cerrado.
  const [openedAt, setOpenedAt] = useState<string | null>(null);
  const open = openedAt === pathname;
  const setOpen = (value: boolean) => setOpenedAt(value ? pathname : null);

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface px-4 py-2 md:hidden">
        <span className="flex items-center gap-2 font-serif text-lg font-semibold">
          <Scale className="size-5 text-brand" aria-hidden="true" />
          Estudio Jurídico
        </span>
        <button
          type="button"
          className="btn-secondary size-10 !px-0"
          aria-expanded={open}
          aria-controls="sidebar-nav"
          aria-label={open ? 'Cerrar menú' : 'Abrir menú'}
          onClick={() => setOpen(!open)}
        >
          {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
        </button>
      </header>

      {open && (
        <div className="fixed inset-0 z-30 bg-ink/40 md:hidden" aria-hidden="true" onClick={() => setOpen(false)} />
      )}

      <aside
        id="sidebar-nav"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-line bg-surface transition-transform md:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="hidden items-center gap-3 px-5 py-5 md:flex">
          <span className="flex size-9 items-center justify-center rounded-md bg-brand text-white">
            <Scale className="size-5" aria-hidden="true" />
          </span>
          <span className="font-serif text-lg font-semibold leading-tight">Estudio Jurídico</span>
        </div>

        <nav aria-label="Principal" className="mt-16 flex-1 space-y-1 overflow-y-auto px-3 md:mt-0">
          {items.map((item) => {
            const Icon = ICONS[item.icon];
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors ${
                  active ? 'bg-brand text-white' : 'text-ink hover:bg-brand-soft'
                }`}
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-line p-3">
          <div className="mb-2 px-1">
            <p className="truncate text-sm font-medium">{userName}</p>
            <p className="text-xs text-muted">{userRole}</p>
          </div>
          <form action={signOutAction}>
            <button type="submit" className="btn-secondary w-full">
              <LogOut className="size-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
