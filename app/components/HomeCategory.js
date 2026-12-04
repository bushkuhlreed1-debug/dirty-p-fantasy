"use client";

import { useLayoutEffect, useRef } from "react";

export default function HomeCategory({ category, className = "", children, defaultOpen = false, id, preferenceScope = "home", ...props }) {
  const detailsRef = useRef(null);
  const storageKey = `dirty-p:${preferenceScope}-category:${category}`;

  useLayoutEffect(() => {
    const details = detailsRef.current;
    if (!details) return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      details.open = saved === null ? defaultOpen : saved === "open";
    } catch {
      details.open = defaultOpen;
    }
    function openForHash() {
      const hash = window.location.hash;
      if (!hash) return;
      let target;
      try { target = document.getElementById(decodeURIComponent(hash.slice(1))); } catch { return; }
      if (target && (target === details || details.contains(target))) {
        details.open = true;
        requestAnimationFrame(() => target.scrollIntoView({block:"start"}));
      }
    }
    openForHash();
    window.addEventListener("hashchange", openForHash);
    return () => window.removeEventListener("hashchange", openForHash);
  }, [storageKey, defaultOpen]);

  function remember(event) {
    if (event.target !== event.currentTarget) return;
    try {
      window.localStorage.setItem(storageKey, event.currentTarget.open ? "open" : "closed");
    } catch {}
  }

  return (
    <details {...props} id={id} ref={detailsRef} open={defaultOpen} className={`${className} dp-home-category`} onToggle={remember}>
      {children}
    </details>
  );
}
