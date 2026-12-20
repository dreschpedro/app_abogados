import { requireProfile } from '@/lib/auth';
import { signOut } from '@/app/auth/actions';
import { Sidebar, type NavItem } from '@/components/sidebar';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();

  const items: NavItem[] = [
    { href: '/', label: 'Panel', icon: 'panel' },
    { href: '/casos', label: 'Casos', icon: 'casos' },
    { href: '/alertas', label: 'Alertas', icon: 'alertas' },
    { href: '/perfil', label: 'Perfil', icon: 'perfil' },
  ];
  if (profile.role === 'superadmin') {
    items.push(
      { href: '/notificaciones', label: 'Notificaciones', icon: 'notificaciones' },
      { href: '/usuarios', label: 'Usuarios', icon: 'usuarios' },
    );
  }

  return (
    <div className="min-h-dvh">
      <Sidebar
        items={items}
        userName={profile.full_name || profile.email}
        userRole={profile.role === 'superadmin' ? 'Superadmin' : 'Abogado/a'}
        signOutAction={signOut}
      />
      <main className="mx-auto max-w-5xl px-4 py-6 md:ml-64 md:px-8 md:py-8">{children}</main>
    </div>
  );
}
