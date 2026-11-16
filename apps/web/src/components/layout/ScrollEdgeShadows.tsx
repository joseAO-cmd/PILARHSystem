"use client";

import { useEffect, useState } from "react";

export function ScrollEdgeShadows() {
  const [edges, setEdges] = useState({ top: false, bottom: false });

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const root = document.documentElement;
        const top = window.scrollY > 8;
        const bottom = window.scrollY + window.innerHeight < root.scrollHeight - 8;
        setEdges((previous) => previous.top === top && previous.bottom === bottom ? previous : { top, bottom });
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    observer.observe(document.documentElement);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, []);

  return <div className="scroll-edge-shadows" aria-hidden="true"><span className={edges.top ? "scroll-edge scroll-edge-top is-visible" : "scroll-edge scroll-edge-top"} /><span className={edges.bottom ? "scroll-edge scroll-edge-bottom is-visible" : "scroll-edge scroll-edge-bottom"} /></div>;
}
