"use client";
import {useState} from "react";
const record=s=>!s?.seasons?"—":s.w+"–"+s.l+(s.t?"–"+s.t:"");
const pct=s=>s?.w+s?.l+s?.t>0?(100*(s.w+s.t/2)/(s.w+s.l+s.t)).toFixed(1)+"%":"—";
const signed=n=>n>0?"+"+n:String(n);
export default function CareerRecordComparison({owners,snapshots,currentSeason}){
 const {years,byOwner}=snapshots;
 const [left,setLeft]=useState(""),[right,setRight]=useState("");
 const [yearA,setYearA]=useState(String(years.includes(2019)?2019:years[0]||currentSeason));
 const [yearB,setYearB]=useState(String(currentSeason));
 const options=[...owners].sort((a,b)=>Number(b.active)-Number(a.active)||a.name.localeCompare(b.name));
 const a=options.find(o=>String(o.id)===left),b=options.find(o=>String(o.id)===right),ready=a&&b&&a.id!==b.id;
 const lo=Math.min(Number(yearA),Number(yearB)),hi=Math.max(Number(yearA),Number(yearB));
 const snapshot=(o,y)=>byOwner[o.id]?.[y];
 const pickOwner=(label,value,set,other)=><label>{label}<select value={value} onChange={e=>set(e.target.value)}><option value="">Choose owner</option>{options.map(o=><option key={o.id} value={String(o.id)} disabled={String(o.id)===other}>{o.name}{o.active?"":" (Former)"}</option>)}</select></label>;
 const pickYear=(label,value,set)=><label>{label}<select value={value} onChange={e=>set(e.target.value)}>{years.map(y=><option key={y} value={y}>{y}{y===currentSeason?" (current)":""}</option>)}</select></label>;
 const cell=(o,y)=>{const s=snapshot(o,y);return <><strong>{record(s)}</strong><small>{s?.seasons?pct(s)+" · "+s.seasons+" seasons":"Not yet played"}</small>{s?.lastPlayed&&s.lastPlayed<y&&<small>Last played {s.lastPlayed}</small>}</>;};
 const diff=o=>{const start=snapshot(o,lo),end=snapshot(o,hi);return {w:(end?.w||0)-(start?.w||0),l:(end?.l||0)-(start?.l||0),t:(end?.t||0)-(start?.t||0)};};
 return <article className="owner-card dp-career-compare">
 <p style={{margin:"0 0 12px",fontSize:13,color:"var(--dp-muted)"}}>Compare two owners' cumulative regular-season records at any two points in league history.</p>
 <div className="dp-career-controls">{pickOwner("Owner 1",left,setLeft,right)}{pickOwner("Owner 2",right,setRight,left)}{pickYear("First season cutoff",yearA,setYearA)}{pickYear("Second season cutoff",yearB,setYearB)}</div>
 {ready?<><table className="dp-career-table"><thead><tr><th>{a.name}</th><th>Career through</th><th>{b.name}</th></tr></thead><tbody>{[...new Set([lo,hi])].map(y=><tr key={y}><td>{cell(a,y)}</td><th scope="row">{y}{y===currentSeason&&<small>Season to date</small>}</th><td>{cell(b,y)}</td></tr>)}{lo!==hi&&<tr><td><strong>{signed(diff(a).w)} wins</strong><small>{diff(a).w}–{diff(a).l}{diff(a).t?"–"+diff(a).t:""}</small></td><th scope="row">Change since {lo}</th><td><strong>{signed(diff(b).w)} wins</strong><small>{diff(b).w}–{diff(b).l}{diff(b).t?"–"+diff(b).t:""}</small></td></tr>}</tbody></table>
 <p style={{fontSize:12,color:"var(--dp-muted)",lineHeight:1.5}}>Each record includes every played season through the selected year. Playoffs and consolation games are excluded. Former owners' totals stop at their final played season; current-season figures include completed results only.</p></>:<p style={{fontSize:13,color:"var(--dp-muted)"}}>Choose two owners to compare.</p>}
 <style>{`
 .dp-career-compare{padding:14px;min-width:0}
 .dp-career-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
 .dp-career-controls label{display:grid;gap:5px;min-width:0;font-size:12px;font-weight:700;color:var(--dp-muted)}
 .dp-career-controls select{width:100%;min-width:0;padding:9px 6px;border:1px solid var(--dp-line);border-radius:8px;background:var(--dp-white);color:var(--dp-ink);font-size:14px}
 .dp-career-table{width:100%;table-layout:fixed;border-collapse:collapse;margin-top:14px;font-size:13px;text-align:center;font-variant-numeric:tabular-nums}
 .dp-career-table td,.dp-career-table th{padding:12px 4px;border-bottom:1px solid var(--dp-line);overflow-wrap:anywhere}
 .dp-career-table th{font-size:12px;color:var(--dp-muted)}
 .dp-career-table th:nth-child(2){width:30%}
 .dp-career-table strong{font-size:17px;display:block}
 .dp-career-table small{display:block;font-size:11px;font-weight:400;color:var(--dp-muted);margin-top:4px}
 `}</style>
 </article>;
}
