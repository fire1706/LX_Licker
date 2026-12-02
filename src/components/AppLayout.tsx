
'use client';

import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import AppFooterNav from './AppFooterNav';
import KickerIcon from './icons/KickerIcon';
import { ThemeToggle } from './ThemeToggle';
import { BarChart3, PlusCircle, History, UserPlus, Swords, Trophy, Shield, LineChart, Tv, Settings, QrCode } from 'lucide-react';

// Full-screen pages (TV kiosk, tournament TV/print view) render without navigation.
const isChromeless = (pathname: string | null) =>
  !!pathname && (pathname === '/tv' || /^\/tournaments\/[^/]+\/tv$/.test(pathname));

const desktopNavItems = [
  { href: '/', label: 'Stats', icon: BarChart3 },
  { href: '/new-match', label: 'New Match', icon: PlusCircle },
  { href: '/tournaments', label: 'Tournaments', icon: Shield },
  { href: '/stats', label: 'Insights', icon: LineChart },
  { href: '/head-to-head', label: 'H2H', icon: Swords },
  { href: '/history', label: 'History', icon: History },
  { href: '/achievements', label: 'Achievements', icon: Trophy },
  { href: '/new-player', label: 'Players', icon: UserPlus },
  { href: '/connect', label: 'Connect a phone', icon: QrCode },
  { href: '/admin', label: 'Admin', icon: Settings },
];

const DesktopNavLink = ({ href, label, icon: Icon, isActive }: { href: string, label: string, icon: React.ElementType, isActive: boolean }) => (
    <Link href={href} className={cn("flex items-center gap-2 p-2 rounded-md", isActive ? "bg-primary/10 text-primary" : "hover:bg-accent")}>
        <Icon className="w-5 h-5" />
        <span>{label}</span>
    </Link>
);


export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (isChromeless(pathname)) return <>{children}</>;

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-56 border-r fixed h-full print:hidden">
          <div className="flex items-center gap-2 h-16 px-4 border-b">
            <KickerIcon className="w-8 h-8 text-primary" />
            <h1 className="text-xl font-bold tracking-tight font-headline">
              Kicker
            </h1>
          </div>
          <nav className="flex flex-col p-4 space-y-2">
            {desktopNavItems.map(item => (
                <DesktopNavLink key={item.href} {...item} isActive={pathname === item.href} />
            ))}
          </nav>
          <Link href="/tv" className="mt-auto m-4 flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground hover:text-foreground" title="Full-screen view for a TV next to the table">
            <Tv className="w-4 h-4" /> TV mode
          </Link>
      </aside>

      <div className="flex flex-col flex-1 min-w-0 md:pl-56">
        <header className="sticky top-0 z-10 flex items-center justify-between h-16 px-4 border-b bg-background/95 backdrop-blur-sm md:justify-end print:hidden">
          <Link href="/" className="flex items-center gap-2 min-h-11 md:hidden">
            <KickerIcon className="w-8 h-8 text-primary" />
            <h1 className="text-xl font-bold tracking-tight font-headline">
              Kicker
            </h1>
          </Link>
          <ThemeToggle />
        </header>

        <main className="flex-1 pb-24 md:pb-6">{children}</main>

        <AppFooterNav />
      </div>
    </div>
  );
}
