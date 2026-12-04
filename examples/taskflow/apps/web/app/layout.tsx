// Example created by CloudsKit (fullstack 0.1.0). App-owned: it replaced the
// starter's layout to add the stylesheet and the signed-in frame. It is never upgraded.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppFrame } from "@/components/app-frame";
import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "TaskFlow",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <AppFrame>{children}</AppFrame>
        </Providers>
      </body>
    </html>
  );
}
