"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { GA_ID } from "@/lib/analytics";

type Gtag = (...args: unknown[]) => void;

export function Analytics() {
  const path = usePathname();
  useEffect(() => {
    const gtag = (window as unknown as { gtag?: Gtag }).gtag;
    if (GA_ID && gtag)
      gtag("event", "page_view", {
        page_path: path,
        page_location: window.location.origin + path,
      });
  }, [path]);
  if (!GA_ID) return null;
  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`}
        strategy="afterInteractive"
      />
      <Script id="ga-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config',${JSON.stringify(GA_ID)},{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false});`}
      </Script>
    </>
  );
}
