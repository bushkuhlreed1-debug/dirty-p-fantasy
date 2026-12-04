import Link from "next/link";

function Sparkline({history}) {
  if(history.length<2)return <span style={{fontSize:11,color:"var(--dp-muted)"}}>New</span>;
  const pts=history.map((p,i)=>(3+i*94/(history.length-1))+","+(38-p.value*.35)).join(" ");
  return <svg viewBox="0 0 100 42" width="98" height="42" role="img" aria-label={history.map(p=>p.year+": "+p.value).join(", ")}><path d="M3 20H97" stroke="var(--dp-line)" strokeDasharray="3 3"/><polyline points={pts} fill="none" stroke={history.at(-1).value>=history[0].value?"#24743e":"#b74848"} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/></svg>;
}
export default function FranchiseStock({stocks,compact=false}) {
  const active=stocks.filter(s=>s.active);
  const movers=active.filter(s=>s.change!==null).sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  const list=compact?(movers.length?movers:active).slice(0,3):active;
  return <section id="franchise-stock" className="section-block" style={{marginTop:20}}>
    <div className="section-heading"><div><p className="eyebrow">FRANCHISE MOMENTUM</p><h2>Franchise Stock Market</h2></div>{compact&&<Link href="/goat#franchise-stock">Full market →</Link>}</div>
    <article className="dp-panel" style={{padding:"8px 16px"}}>
      <p style={{fontSize:13,lineHeight:1.5,color:"var(--dp-muted)",margin:"8px 0 12px"}}><strong>Stock rating: 0–100.</strong> Higher means stronger recent franchise performance. The +/− number is the change from the previous played season, and the chart shows the rating over time. This is separate from career GOAT points.</p>
      <details style={{margin:"0 0 8px",fontSize:12,lineHeight:1.6}}><summary style={{cursor:"pointer",fontWeight:650}}>How is stock calculated?</summary><div style={{padding:"8px 0"}}>{[["Current season win rate","30%"],["Previous three seasons' win rate","25%"],["Previous three seasons' playoff success","20%"],["Current scoring percentile","15%"],["Improvement vs. prior seasons","10%"]].map(([label,weight])=><div key={label} style={{display:"flex",justifyContent:"space-between",gap:8,padding:"4px 0"}}><span>{label}</span><strong>{weight}</strong></div>)}<p style={{marginBottom:0,color:"var(--dp-muted)"}}>Playoff success scores 100 for a title, 75 for a finals appearance, 50 for a playoff appearance and 0 for missing the playoffs. Missing inputs are excluded and remaining weights normalized. Current-season ratings are provisional.</p></div></details>
    {list.length?list.map((s,i)=><details key={s.id} style={{borderBottom:"1px solid var(--dp-line)",padding:"11px 0"}}>
      <summary style={{listStyle:"none",cursor:"pointer",display:"grid",gridTemplateColumns:"minmax(0,1fr) 100px 65px",alignItems:"center",gap:8}}>
      <div><strong>{!compact&&i+1+". "}{s.name}</strong><div style={{fontSize:12,color:s.change>0?"#24743e":s.change<0?"#b74848":"var(--dp-muted)"}}>{s.change===null?"New":(s.change>0?"+":"")+s.change.toFixed(1)+" vs. prior season"}</div></div>
      <Sparkline history={s.history}/><strong style={{fontSize:22,textAlign:"right"}}>{s.value.toFixed(1)}<span style={{display:"block",fontSize:10,fontWeight:500,color:"var(--dp-muted)"}}>/ 100</span></strong></summary>
      <div style={{padding:"8px 0",fontSize:13}}>{s.components.map(c=><div key={c.label} style={{display:"flex",justifyContent:"space-between",padding:"5px 0"}}><span>{c.label}</span><strong>{c.value.toFixed(1)}</strong></div>)}<Link href={"/owners/"+s.id}>Owner profile →</Link></div>
    </details>):<p>Not enough completed season results yet.</p>}
    {!compact&&<>
      <details style={{margin:"12px 0"}}><summary>Former franchises ({stocks.filter(s=>!s.active).length})</summary>{stocks.filter(s=>!s.active).map(s=><div key={s.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"8px 0",borderBottom:"1px solid var(--dp-line)"}}><Link href={"/owners/"+s.id}>{s.name}</Link><Sparkline history={s.history}/><span>{s.value.toFixed(1)} · {s.year}</span></div>)}</details></>}
    </article></section>;
}

export function OwnerStockHistory({stock}) {
 if(!stock)return null;
 return <section className="section-block" style={{marginTop:16}}><div className="section-heading"><div><p className="eyebrow">FRANCHISE MOMENTUM</p><h2>Stock History</h2></div><Link href="/goat#franchise-stock">Full market →</Link></div><article className="dp-panel" style={{padding:16}}><div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}><div><strong style={{fontSize:30}}>{stock.value.toFixed(1)}</strong><p style={{margin:"4px 0",fontSize:12,color:"var(--dp-muted)"}}>{stock.year} · {stock.active?"Active":"Former"} franchise · Index /100</p></div><Sparkline history={stock.history}/></div><details><summary>Year-by-year stock ratings</summary>{stock.history.map(s=><div key={s.year} style={{display:"grid",gridTemplateColumns:"44px minmax(0,1fr) 42px",alignItems:"center",gap:8,padding:"6px 0"}}><span>{s.year}</span><div style={{height:8,borderRadius:5,background:"var(--dp-line)"}}><div style={{height:8,borderRadius:5,width:s.value+"%",background:"#34734b"}}/></div><strong style={{textAlign:"right"}}>{s.value.toFixed(1)}</strong></div>)}</details></article></section>;
}
