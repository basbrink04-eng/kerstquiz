import type { Metadata, Viewport } from 'next';
import { Courier_Prime, Saira, Saira_Condensed } from 'next/font/google';
import './globals.css';

const body = Saira({ subsets: ['latin'], variable: '--f-body' });
const display = Saira_Condensed({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--f-display' });
const typed = Courier_Prime({ subsets: ['latin'], weight: '400', variable: '--f-typed' });

export const metadata: Metadata = { title: 'Kerstquiz 2026', robots: { index: false, follow: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0b1222' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="nl" className={`${body.variable} ${display.variable} ${typed.variable}`}><body>{children}</body></html>;
}
