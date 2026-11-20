import Image from "next/image";
import { useId, type CSSProperties } from "react";

const layers = ["outline", "trace", "color"] as const;

export function AnimatedBrandLogo({ priority = false }: { priority?: boolean }) {
  const filterId = useId();
  return (
    <div className="animated-brand-logo" aria-hidden="true" style={{ "--brand-outline": `url(#${filterId})` } as CSSProperties}>
      <svg className="animated-brand-logo-defs" width="0" height="0" focusable="false">
        <defs>
          <filter id={filterId} x="-3%" y="-3%" width="106%" height="106%">
            <feMorphology in="SourceAlpha" operator="dilate" radius="3" result="expanded" />
            <feComposite in="expanded" in2="SourceAlpha" operator="out" result="outline" />
            <feFlood className="animated-brand-logo-ink" result="ink" />
            <feComposite in="ink" in2="outline" operator="in" />
          </filter>
        </defs>
      </svg>
      {layers.map((layer) => (
        <Image
          key={layer}
          className={`animated-brand-logo-${layer}`}
          src="/LogoPILARHplano.png"
          alt=""
          width={3000}
          height={2100}
          sizes="(max-width: 489px) 72vw, 352px"
          loading="eager"
          priority={priority}
        />
      ))}
    </div>
  );
}
