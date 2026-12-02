'use client';

import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const FORMATS = [
  { value: 'excel', label: 'Excel (comma)' },
  { value: 'excel-semicolon', label: 'Excel (semicolon, EU)' },
  { value: 'sheets', label: 'Google Sheets' },
];

/** CSV download menu (players with stats, matches with names). Visible to everyone. */
export default function ExportMenu({ size = 'sm' }: { size?: 'sm' | 'default' }) {
  const download = (kind: 'players' | 'matches', format: string) => {
    // A plain navigation lets the browser handle the attachment download.
    window.location.href = `/api/export/${kind}?format=${format}`;
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={size}>
          <Download className="w-4 h-4 mr-2" /> Export CSV
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {(['matches', 'players'] as const).map((kind, i) => (
          <div key={kind}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{kind === 'matches' ? 'Matches' : 'Players + stats'}</DropdownMenuLabel>
            {FORMATS.map(f => (
              <DropdownMenuItem key={f.value} onSelect={() => download(kind, f.value)}>
                {f.label}
              </DropdownMenuItem>
            ))}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
