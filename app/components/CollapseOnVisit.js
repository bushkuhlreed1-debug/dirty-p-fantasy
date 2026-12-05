"use client";
import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";

export default function CollapseOnVisit() {
 const pathname=usePathname();
 useLayoutEffect(()=>{
   const reset=()=>{for(const section of document.querySelectorAll("details[open]"))section.open=false;};
   // Fresh navigation, app background/foreground and browser back-forward restoration.
   // Never save expansion preferences or reset on ordinary data refreshes.
   reset();
   document.addEventListener("visibilitychange",reset);
   window.addEventListener("pagehide",reset);
   window.addEventListener("pageshow",reset);
   return ()=>{
     document.removeEventListener("visibilitychange",reset);
     window.removeEventListener("pagehide",reset);
     window.removeEventListener("pageshow",reset);
   };
 },[pathname]);
 return null;
}
