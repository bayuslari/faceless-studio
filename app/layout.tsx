import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { ProjectProvider } from '@/hooks/ProjectContext';
import './globals.css';

const sans = Inter({ subsets: ['latin'], variable: '--font-sans' });
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'Faceless Studio',
  description: 'From topic to timeline: script, voiceover, footage, and editor in one place.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <ProjectProvider>{children}</ProjectProvider>
      </body>
    </html>
  );
}
