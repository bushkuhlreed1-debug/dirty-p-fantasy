"use client";

import { useState } from "react";
import Link from "next/link";

const record = (w,l,t=0) => t ? w+"-"+l+"-"+t : w+"-"+l;
const pct = (w,l,t=0) => w+l+t ? (w+t/2)/(w+l+t)*100 : null;
const percent = v => v==null ? "—" : v.toFixed(1)+"%";
const empty = {w:0,l:0,t:0};
const recordOf = s => record(s.w,s.l,s.t);

export default function OwnerComparison({ owners, pairs }) {
  const [leftId,setLeftId] = useState("");
  const [rightId,setRightId] = useState("");
  const options = [...owners].sort((a,b)=>Number(b.active)-Number(a.active)||a.name.localeCompare(b.name));
  const left=owners.find(o=>String(o.id)===leftId);
  const right=owners.find(o=>String(o.id)===rightId);
  const selected=left&&right&&left.id!==right.id;
  const stats=o=>[
    o.goatRank==null?"—":"#"+o.goatRank,
    o.goatScore??"—",
    o.seasons,
    record(o.wins,o.losses,o.ties),
    percent(pct(o.wins,o.losses,o.ties)),
    o.titles,
    o.finals,
    o.playoffAppearances,
    recordOf(o.playoff),
    percent(pct(o.playoff.w,o.playoff.l,o.playoff.t)),
    o.thirdPlaceWins,
    o.pointsLeaderYears.length,
    o.bestRecordYears.length,
    recordOf(o.consolation),
  ];
  const labels=["GOAT rank","GOAT points","Seasons","Regular-season record","Regular-season win %","Championships","Finals appearances","Playoff appearances","Playoff record","Playoff win %","Third-place wins","Scoring leader seasons","Best-record seasons","Consolation record"];
  const lv=selected?stats(left):[],rv=selected?stats(right):[];
  const low=selected?Math.min(Number(left.id),Number(right.id)):0;
  const high=selected?Math.max(Number(left.id),Number(right.id)):0;
  const pair=selected?pairs[low+":"+high]:null;
  const flip=selected&&Number(left.id)!==low;
  const matchupRows=[["All matchups","all"],["Regular season","regular"],["Playoffs","playoff"],["Consolation","consolation"]];
  function pairRecord(key,reverse) {
    const s=pair?.[key]||empty;
    return reverse?record(s.l,s.w,s.t):recordOf(s);
  }
  function compare(i) {
    if (!selected) return 0;
    const numeric = [0,1,2,4,5,6,7,9,10,11,12];
    if (!numeric.includes(i)) return 0;
    const a=parseFloat(String(lv[i]).replace("#","")), b=parseFloat(String(rv[i]).replace("#",""));
    if(!Number.isFinite(a)||!Number.isFinite(b)||a===b)return 0;
    return (i===0?a<b:a>b)?-1:1;
  }
  function selector(label,value,onChange,other){
    return <label className="dp-compare-select"><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}><option value="">Choose owner</option>{options.map(o=><option key={o.id} value={String(o.id)} disabled={String(o.id)===other}>{o.name}{o.active?"":" (Former)"}</option>)}</select></label>;
  }
  return <article className="owner-card dp-owner-compare">
    <div className="dp-compare-controls">
      {selector("Owner 1",leftId,setLeftId,rightId)}
      {selector("Owner 2",rightId,setRightId,leftId)}
    </div>
    {!selected?<p className="dp-compare-hint">Select any two active or former owners to compare their careers.</p>:<>
      <div className="dp-compare-duel">
        <Link href={"/owners/"+left.id}><strong>{left.name}</strong><small>{left.firstYear??"—"}–{left.lastYear??"—"}</small></Link>
        <span>VS</span>
        <Link href={"/owners/"+right.id}><strong>{right.name}</strong><small>{right.firstYear??"—"}–{right.lastYear??"—"}</small></Link>
      </div>
      <h3 className="dp-compare-heading">Career comparison</h3>
      <table className="dp-compare-table" aria-label="Career comparison"><thead><tr><th scope="col">{left.name}</th><th scope="col">Statistic</th><th scope="col">{right.name}</th></tr></thead><tbody>{labels.map((label,i)=><tr key={label}><td className={compare(i)===-1?"dp-compare-leader":""}>{lv[i]}</td><th scope="row">{label}</th><td className={compare(i)===1?"dp-compare-leader":""}>{rv[i]}</td></tr>)}</tbody></table>
      <h3 className="dp-compare-heading">Head-to-head</h3>
      <table className="dp-compare-table" aria-label="Head-to-head results"><thead><tr><th scope="col">{left.name}</th><th scope="col">Matchups</th><th scope="col">{right.name}</th></tr></thead><tbody>{matchupRows.map(([label,key])=><tr key={key}><td>{pairRecord(key,flip)}</td><th scope="row">{label}</th><td>{pairRecord(key,!flip)}</td></tr>)}</tbody></table>
      <p className="dp-compare-hint">Head-to-head includes completed games only. Career totals include the current season; regular-season award bonuses require a completed regular season.</p>
    </>}
    <style>{`
      .dp-owner-compare{padding:16px;min-width:0;}
      .dp-compare-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}
      .dp-compare-select{display:grid;gap:6px;min-width:0;color:var(--dp-muted);font-size:12px;font-weight:700;}
      .dp-compare-select select{width:100%;min-width:0;padding:10px 8px;border:1px solid var(--dp-line);border-radius:8px;background:var(--dp-raised);color:var(--dp-ink);font:inherit;font-size:14px;}
      .dp-compare-duel{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);gap:10px;align-items:center;margin:18px 0 12px;padding:14px 8px;background:var(--dp-soft);border-radius:10px;text-align:center;}
      .dp-compare-duel a{display:grid;gap:4px;min-width:0;overflow-wrap:anywhere;color:var(--dp-ink);text-decoration:none;}
      .dp-compare-duel small,.dp-compare-duel>span{font-size:11px;color:var(--dp-muted);}
      .dp-compare-duel strong{font-size:15px;}
      .dp-compare-heading{margin:18px 0 8px;font-size:15px;}
      .dp-compare-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px;font-variant-numeric:tabular-nums;}
      .dp-compare-table th,.dp-compare-table td{padding:10px 4px;border-bottom:1px solid var(--dp-line);text-align:center;overflow-wrap:anywhere;}
      .dp-compare-table thead th{font-size:11px;color:var(--dp-muted);font-weight:700;}
      .dp-compare-table th:nth-child(2),.dp-compare-table tbody th{width:42%;color:var(--dp-muted);font-size:11px;font-weight:600;}
      .dp-compare-table td{font-weight:650;color:var(--dp-ink);}
      .dp-compare-table td.dp-compare-leader{color:var(--dp-green);background:var(--dp-soft);font-weight:850;}
      .dp-compare-hint{font-size:12px;color:var(--dp-muted);line-height:1.5;margin:12px 0 0;}
      @media(max-width:450px){.dp-owner-compare{padding:10px;}.dp-compare-controls{gap:8px;}.dp-compare-table{font-size:12px;}.dp-compare-select select{font-size:12px;}}
    `}</style>
  </article>;
}
