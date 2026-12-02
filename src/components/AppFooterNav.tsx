
'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { BarChart3, PlusCircle, History, UserPlus, Swords, Trophy, Shield, LineChart, MoreHorizontal, LayoutGrid, Tv, Settings, QrCode } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from './ui/sheet';
import { Button } from './ui/button';
import KickerIcon from './icons/KickerIcon';

const mainNavItems = [
  { href: '/', label: 'Stats', icon: BarChart3 },
  { href: '/new-match', label: 'New Match', icon: PlusCircle },
  { href: '/tournaments', label: 'Tournaments', icon: Shield },
];

const moreNavItems = [
  { href: '/stats', label: 'Insights', icon: LineChart },
  { href: '/head-to-head', label: 'H2H', icon: Swords },
  { href: '/history', label: 'History', icon: History },
  { href: '/achievements', label: 'Achievements', icon: Trophy },
  { href: '/new-player', label: 'Players', icon: UserPlus },
  { href: '/tv', label: 'TV mode', icon: Tv },
  { href: '/connect', label: 'Connect a phone', icon: QrCode },
  { href: '/admin', label: 'Admin', icon: Settings },
];

const NavLink = ({ href, label, icon: Icon, isActive, isSheetLink = false, onClick }: { href: string, label: string, icon: React.ElementType, isActive: boolean, isSheetLink?: boolean, onClick?: () => void }) => (
  <Link
    href={href}
    onClick={onClick}
    className={cn(
      'flex items-center gap-4 rounded-md transition-colors',
      isSheetLink 
        ? 'p-3 text-base' 
        : 'flex-col justify-center w-full h-full gap-1 text-xs text-center',
      isActive
        ? 'text-primary bg-primary/10'
        : 'text-muted-foreground hover:text-foreground hover:bg-accent'
    )}
  >
    <Icon className={cn("w-6 h-6", isSheetLink && "w-5 h-5")} />
    <span className="truncate">{label}</span>
  </Link>
);

export default function AppFooterNav() {
    const pathname = usePathname();
    const [isSheetOpen, setIsSheetOpen] = useState(false);

    return (
        <footer className="fixed bottom-0 left-0 right-0 z-10 border-t bg-background/95 backdrop-blur-sm md:hidden print:hidden">
            <nav className="grid grid-cols-4 items-center justify-around h-16 px-2 mx-auto">
              {mainNavItems.map((item) => (
                <NavLink key={item.href} {...item} isActive={pathname === item.href} />
              ))}
              <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
                <SheetTrigger asChild>
                   <button
                    className={cn(
                      'flex flex-col items-center justify-center w-full h-full gap-1 text-xs transition-colors text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <LayoutGrid className="w-6 h-6" />
                    <span className="truncate">More</span>
                  </button>
                </SheetTrigger>
                <SheetContent side="bottom" className="rounded-t-lg">
                    <SheetHeader className="mb-4 text-left">
                        <SheetTitle>More Pages</SheetTitle>
                    </SheetHeader>
                    <div className="grid grid-cols-2 gap-2">
                       {moreNavItems.map((item) => (
                          <NavLink 
                            key={item.href} 
                            {...item} 
                            isActive={pathname === item.href} 
                            isSheetLink
                            onClick={() => setIsSheetOpen(false)}
                          />
                        ))}
                    </div>
                </SheetContent>
              </Sheet>
            </nav>
        </footer>
    );
}
