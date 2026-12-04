"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function HomeCategory({ category, className = "", children, defaultOpen, id, preferenceScope, resetOnParentClose, startCollapsed = false, ...props }) {
  const detailsRef = useRef(null);
  const pathname = usePathname();

  useLayoutEffect(() => {
    const details = detailsRef.current;
    if (!details) return;
    // Reset each section to its chosen starting state on a new visit.
    function reset() { details.open = !startCollapsed; for (const child of details.querySelectorAll("details")) child.open = child.dataset.startCollapsed !== "true"; }
    function expand() { details.open = true; }
    function onVisible() {
      if (document.visibilityState === "visible") reset();
    }
    function onPageShow(event) {
      if (event.persisted) reset();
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
    reset();
    openForHash();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("hashchange", openForHash);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("hashchange", openForHash);
    };
  }, [pathname, category, startCollapsed]);

  return (
    <details {...props} id={id} ref={detailsRef} open={!startCollapsed} data-start-collapsed={startCollapsed ? "true" : undefined} className={`${className} dp-home-category`}>
      {children}
    </details>
  );
}
