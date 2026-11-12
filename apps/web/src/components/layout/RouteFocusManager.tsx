"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function RouteFocusManager() {
  const pathname = usePathname();

  useEffect(() => {
    const heading = document.querySelector<HTMLElement>("#main-content h1");
    if (!heading) return;

    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [pathname]);

  return null;
}
