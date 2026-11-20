"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatedBrandLogo } from "./AnimatedBrandLogo";

export function RouteLoadingOverlay() {
  const pathname = usePathname();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(false);
    const begin = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target || link.hasAttribute("download")) return;
      const next = new URL(link.href, window.location.href);
      if (next.origin !== window.location.origin || next.pathname === window.location.pathname) return;
      setLoading(true);
    };
    document.addEventListener("click", begin, true);
    return () => document.removeEventListener("click", begin, true);
  }, [pathname]);

  return loading ? (
    <div className="route-loading-overlay" role="status">
      <AnimatedBrandLogo />
      <span>Cargando...</span>
    </div>
  ) : null;
}
