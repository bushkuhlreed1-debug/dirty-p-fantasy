"use client";
import HomeCategory from "./HomeCategory";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

const KEY = "dirty-p-discovery-v1";
const random = list => list[Math.floor(Math.random() * list.length)];

function readHistory() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { recent: Array.isArray(value.recent) ? value.recent : [], seenOwners: Array.isArray(value.seenOwners) ? value.seenOwners : [] };
  } catch { return { recent: [], seenOwners: [] }; }
}

export default function DidYouKnow({ facts, preferenceScope="intelligence" }) {
  const [selected, setSelected] = useState(null);
  const current = useRef(null);
  const latest = useRef(facts);
  latest.current = facts;
  const memory = useRef(null);
  const choose = useCallback(() => {
    const all = latest.current;
    if (!all.length) return;
    const stored = memory.current || readHistory();
    const ids = [...new Set(all.map(f => f.ownerId))];
    let unseen = ids.filter(id => !stored.seenOwners.includes(id));
    let seenOwners = stored.seenOwners.filter(id => ids.includes(id));
    if (!unseen.length) {
      seenOwners = [];
      unseen = ids.length > 1 ? ids.filter(id => id !== current.current?.ownerId && id !== stored.seenOwners.at(-1)) : ids;
      if (!unseen.length) unseen = ids;
    }
    const fresh = all.filter(f => !stored.recent.includes(f.id));
    const eligible = unseen.filter(id => fresh.some(f => f.ownerId === id));
    const ownerId = random(eligible.length ? eligible : unseen);
    const pool = all.filter(f => f.ownerId === ownerId);
    const candidates = pool.filter(f => !stored.recent.includes(f.id));
    const previous = current.current?.id || stored.recent[0];
    const alternatives = pool.filter(f => f.id !== previous);
    const next = random(candidates.length ? candidates : alternatives.length ? alternatives : pool);
    const state = { recent: [next.id, ...stored.recent.filter(id => id !== next.id)].slice(0, 20), seenOwners: [...seenOwners, ownerId] };
    memory.current = state;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
    current.current = next;
    setSelected(next);
  }, []);

  useEffect(() => {
    if (!latest.current.length) return;
    if (!current.current) choose();
    const onVisible = () => { if (document.visibilityState === "visible") choose(); };
    const onPageShow = event => { if (event.persisted && document.visibilityState === "visible") choose(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [choose, facts.length > 0]);

  if (!facts.length) return null;
  const fact = facts.find(f => f.id === selected?.id) || selected;
  return (
    <HomeCategory category="did-you-know" preferenceScope={preferenceScope} defaultOpen className="section-block" aria-label="Did You Know?" style={{ marginTop: 18 }}>
      <summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">DIRTY P RESEARCH</p><h2>Did You Know?</h2></div></summary>
      <div className="dp-panel" style={{ padding: "18px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span style={{fontSize:12}}>Historical discovery</span>
          <button type="button" onClick={choose} aria-label="Shuffle historical discovery" style={{ background: "transparent", color: "inherit", border: "1px solid #a0a0a0", borderRadius: 8, padding: "8px 12px", font: "inherit", fontSize: 13, cursor: "pointer" }}>⤨ Shuffle</button>
        </div>
        <div aria-live="polite" style={{ minHeight: 90, marginTop: 14 }}>
          {fact ? <><p className="eyebrow" style={{ margin: "0 0 5px" }}>{fact.owner} · {fact.category}</p><h3 style={{ margin: "0 0 7px", fontSize: 18 }}>{fact.title}</h3><p style={{ margin: "0 0 10px", lineHeight: 1.5 }}>{fact.body}</p><Link href={"/owners/" + fact.ownerId} style={{ fontSize: 13 }}>View owner history →</Link></> : <p>Exploring the league archives…</p>}
        </div>
      </div>
    </HomeCategory>
  );
}
