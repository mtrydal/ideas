import './globals.css';

export const metadata = {
  title: 'Trueshot (Next.js)',
  description: 'Trueshot frontend for webcam capture and workflow against Azure Functions',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}
