"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function HomeCategory({ category, className = "", children, defaultOpen, id, preferenceScope, resetOnParentClose, ...props }) {
  const detailsRef = useRef(null);
  const pathname = usePathname();

  useLayoutEffect(() => {
    const details = detailsRef.current;
    if (!details) return;
    // A new visit always starts expanded; manual toggles last only for this visit.
    function expand() { details.open = true; for (const child of details.querySelectorAll("details")) child.open = true; }
    function onVisible() {
      if (document.visibilityState === "visible") expand();
    }
    function onPageShow(event) {
      if (event.persisted) expand();
    }
    function openForHash() {
      const hash = window.location.hash;
      if (!hash) return;
      let target;
      try { target = document.getElementById(decodeURIComponent(hash.slice(1))); } catch { return; }
      if (target && (target === details || details.contains(target))) {
        expand();
        requestAnimationFrame(() => target.scrollIntoView({block:"start"}));
      }
    }
    expand();
    openForHash();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("hashchange", openForHash);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("hashchange", openForHash);
    };
  }, [pathname, category]);

  return (
    <details {...props} id={id} ref={detailsRef} open className={`${className} dp-home-category`}>
      {children}
    </details>
  );
}
