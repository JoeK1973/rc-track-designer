import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RC Track Designer",
  description: "Design RC racing track layouts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
