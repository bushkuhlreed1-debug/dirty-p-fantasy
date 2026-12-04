import Image from "next/image";
import Link from "next/link";
import { getLeagueData } from "../lib/leagueData";
import { buildDiscoveryFacts, buildFranchiseStock } from "../lib/discoveryResearch";
import { careerMilestones } from "../lib/careerMilestones";
import { getCompletedSeasonChampion } from "../lib/completedSeasonChampion";
import DidYouKnow from "./components/DidYouKnow";
import FranchiseStock from "./components/FranchiseStock";
import NflLogoRibbon from "./components/NflLogoRibbon";

export const dynamic = "force-dynamic";
const rate=t=>{const g=Number(t.wins||0)+Number(t.losses||0)+Number(t.ties||0);return g?(Number(t.wins||0)+Number(t.ties||0)/2)/g:0;};
const rec=t=>t.wins+"-"+t.losses+(t.ties?"-"+t.ties:"");
const tile={display:"block",border:"1px solid var(--dp-line)",borderRadius:12,padding:14,textDecoration:"none",color:"inherit",background:"var(--dp-white)"};
export default async function Home() {
  let league;
  try {league=await getLeagueData();}catch(e){return <main className="page-shell"><h1>Dirty P</h1><p>League data unavailable: {e.message}</p><Link href="/season">Season Central →</Link></main>;}
  const year=Number(league.currentSeason),week=Number(league.currentWeek||1),teams=league.currentTeams||[];
  const ranked=[...teams].sort((a,b)=>rate(b)-rate(a)||Number(b.points_for)-Number(a.points_for));
  const top=ranked[0],scoring=[...teams].sort((a,b)=>Number(b.points_for)-Number(a.points_for))[0];
  const done=(league.completedCurrentMatchups||[]).filter(g=>Number(g.matchup_period)===week);
  const scheduled=(league.currentSeasonMatchups||[]).filter(g=>Number(g.matchup_period)===week);
  const facts=buildDiscoveryFacts(league),stocks=buildFranchiseStock(league);
  const recent=(league.completedCurrentMatchups||[]).filter(g=>g.home_score!=null&&g.away_score!=null).sort((a,b)=>Number(b.matchup_period)-Number(a.matchup_period));
  const latestWeek=recent[0]?.matchup_period;
  const close=recent.filter(g=>g.matchup_period===latestWeek).sort((a,b)=>Math.abs(a.home_score-a.away_score)-Math.abs(b.home_score-b.away_score))[0];
  const names=new Map(league.owners.map(o=>[Number(o.id),o.name]));
  const champion=getCompletedSeasonChampion(league);
  const phase=champion?"Season complete":week>Number(league.regularSeasonMatchupCount||Infinity)?"Postseason":"Regular season";
  const milestones=[...careerMilestones(league).values()].filter(s=>teams.some(t=>Number(t.owner_id)===s.ownerId)).map(s=>({...s,target:(Math.floor(s.wins/25)+1)*25})).map(s=>({...s,distance:s.target-s.wins})).sort((a,b)=>a.distance-b.distance).slice(0,3);
  return <main className="page-shell">
    <NflLogoRibbon ownerNames={Object.fromEntries(teams.map(t=>[t.espn_team_id,t.owner_name]))}/>
    <header className="owners-hero dp-home-hero" style={{display:"flex",alignItems:"center",gap:14}}><Image src="/dirty-p-logo.png" width={76} height={76} alt="" priority/><div><p className="eyebrow">PEARLAND, TEXAS · EST. 2014</p><h1>Dirty P Fantasy Football</h1><p>Every season has a story.</p></div></header>
    <DidYouKnow facts={facts}/>
    <section className="section-block" style={{marginTop:20}}><div className="section-heading"><div><p className="eyebrow">{year} · {phase}</p><h2>Season Central</h2></div><Link href="/season">Full season →</Link></div><Link href="/season" style={tile}><div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>{[["Current week",week],["Matchups",scheduled.length],["Final",done.length]].map(([label,value])=><div key={label}><span style={{fontSize:12,color:"var(--dp-muted)"}}>{label}</span><strong style={{display:"block",fontSize:26}}>{value}</strong></div>)}</div><p style={{marginBottom:0,fontSize:13}}>Scoreboard, standings, playoff race and live record watch →</p></Link></section>
    <section className="section-block" style={{marginTop:20}}><div className="section-heading"><div><p className="eyebrow">CURRENT LEAGUE NOTES</p><h2>Around the League</h2></div></div><article className="dp-panel" style={{padding:16}}>
      {champion&&<p><strong>Season champion.</strong> {champion.name} won the {year} Dirty P championship.</p>}
      {top&&<p><strong>Best current record.</strong> {top.owner_name} sits at {rec(top)} ({(rate(top)*100).toFixed(1)}%).</p>}
      {scoring&&Number(scoring.points_for)>0&&<p><strong>Scoring leader.</strong> {scoring.owner_name} has {Number(scoring.points_for).toFixed(2)} points for this season.</p>}
      {close&&<p><strong>Closest latest completed matchup.</strong> {names.get(Number(close.home_owner_id))||"Home"} and {names.get(Number(close.away_owner_id))||"Away"} were separated by {Math.abs(close.home_score-close.away_score).toFixed(2)} points in matchup {latestWeek}.</p>}
      {!top&&<p>Current standings are unavailable.</p>}<Link href="/season">Follow the competition →</Link>
    </article></section>
    <FranchiseStock stocks={stocks} compact/>
    {milestones.length>0&&<section className="section-block" style={{marginTop:20}}><div className="section-heading"><div><p className="eyebrow">CAREER WIN MILESTONES</p><h2>Legacy Watch</h2></div></div><article className="dp-panel" style={{padding:16}}>{milestones.map(s=><div key={s.ownerId} style={{marginBottom:12}}><div style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:13}}><Link href={"/owners/"+s.ownerId}><strong>{s.name}</strong></Link><span>{s.distance} wins from {s.target}</span></div><div style={{height:7,borderRadius:6,background:"var(--dp-line)",marginTop:6}}><div style={{height:7,borderRadius:6,width:(100*s.wins/s.target)+"%",background:"#34734b"}}/></div></div>)}</article></section>}
    <section className="section-block" style={{marginTop:20}}><div className="section-heading"><div><p className="eyebrow">RESEARCH DEPARTMENT</p><h2>Dirty P Intelligence</h2></div></div><Link href="/intelligence" style={tile}><strong>Ask a question about the league.</strong><p style={{fontSize:14}}>Compare owners, discover the best eras, examine historical records or explore a forgotten rivalry.</p><span>Open Intelligence →</span></Link></section>
    <section className="section-block" style={{marginTop:20}}><div className="section-heading"><div><p className="eyebrow">THE ARCHIVE</p><h2>Explore Dirty P</h2></div></div><div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10}}>{[["/goat","GOAT Rankings","All-time greatness"],["/owners","Owners","Franchise profiles"],["/history","History","Champions and records"],["/scoreboard","Payouts","Weekly winners"]].map(([href,title,desc])=><Link key={href} href={href} style={tile}><strong>{title}</strong><div style={{fontSize:12,color:"var(--dp-muted)",marginTop:4}}>{desc}</div></Link>)}</div></section>
    <footer className="site-footer"><strong>Dirty P Fantasy Football</strong><span>The League Archive · Est. 2014</span></footer>
  </main>;
}
