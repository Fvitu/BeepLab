import type { Metadata } from 'next';
import { Space_Grotesk, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const spaceGrotesk = Space_Grotesk({
  variable: '--font-sans',
  subsets: ['latin'],
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'BeepLab — Linux Beep Script Debugger & Synth',
  description:
    'Paste, visualize, debug, and play Linux PC-speaker beep shell scripts directly in your browser.',
  other: {
    'darkreader-lock': 'true',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${spaceGrotesk.variable} ${jetbrainsMono.variable} dark h-full antialiased`}
    >
      <body className="h-full bg-[#0A0C0F] text-[#F1F5F9] font-sans selection:bg-[#38BDF8]/25 selection:text-[#38BDF8]">
        {children}
      </body>
    </html>
  );
}
