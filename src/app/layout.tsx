import type { Metadata, Viewport } from 'next';
import './globals.css';
import { PT_Sans } from 'next/font/google';
import { cn } from '@/lib/utils';
import { DataProvider } from '@/context/DataContext';
import AppLayout from '@/components/AppLayout';
import { Toaster } from "@/components/ui/toaster"
import { ThemeProvider } from '@/components/ThemeProvider';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

const ptSans = PT_Sans({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-pt-sans',
});

export const metadata: Metadata = {
  title: 'Lambdax Kicker',
  description: 'Track your Kicker match results and statistics.',
  manifest: '/manifest.json',
  applicationName: 'LX Kicker',
  appleWebApp: { capable: true, title: 'Kicker', statusBarStyle: 'black-translucent' },
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  themeColor: '#0A0A0A',
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={cn('font-body antialiased', ptSans.variable)}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <DataProvider>
            <AppLayout>{children}</AppLayout>
            <Toaster />
            <ServiceWorkerRegister />
          </DataProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
