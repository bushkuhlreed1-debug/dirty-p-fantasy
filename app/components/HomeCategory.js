"use client";

import { useLayoutEffect, useRef } from "react";

export default function HomeCategory({ category, className = "", children, defaultOpen = false, id, preferenceScope = "home", resetOnParentClose = false, ...props }) {
  const detailsRef = useRef(null);
  const storageKey = `dirty-p:${preferenceScope}-category:${category}`;

  useLayoutEffect(() => {
    const details = detailsRef.current;
    if (!details) return;
    const parent = resetOnParentClose ? details.parentElement?.closest("details") : null;
    function resetWhenParentCloses() {
      if (parent && !parent.open) details.open = false;
    }
    if (resetOnParentClose) {
      details.open = false;
      parent?.addEventListener("toggle", resetWhenParentCloses);
    } else try {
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
    return () => {
      window.removeEventListener("hashchange", openForHash);
      parent?.removeEventListener("toggle", resetWhenParentCloses);
    };
  }, [storageKey, defaultOpen, resetOnParentClose]);

  function remember(event) {
    if (event.target !== event.currentTarget || resetOnParentClose) return;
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
