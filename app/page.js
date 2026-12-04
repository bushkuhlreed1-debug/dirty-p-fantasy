import Image from "next/image";
import Link from "next/link";
import { getLeagueData } from "../lib/leagueData";
import { buildDiscoveryFacts, buildFranchiseStock } from "../lib/discoveryResearch";
import { careerMilestones } from "../lib/careerMilestones";
import { buildAroundLeagueStories } from "../lib/aroundLeagueStory";
import { getCompletedSeasonChampion } from "../lib/completedSeasonChampion";
import DidYouKnow from "./components/DidYouKnow";
import HomeCategory from "./components/HomeCategory";
import FranchiseStock from "./components/FranchiseStock";
import NflLogoRibbon from "./components/NflLogoRibbon";

export const dynamic = "force-dynamic";
const tile={display:"block",border:"1px solid var(--dp-line)",borderRadius:12,padding:14,textDecoration:"none",color:"inherit",background:"var(--dp-white)"};
export default async function Home() {
  let league;
  try {league=await getLeagueData();}catch(e){return <main className="page-shell"><h1>Dirty P</h1><p>League data unavailable: {e.message}</p><Link href="/season">Season Central →</Link></main>;}
  const year=Number(league.currentSeason),week=Number(league.currentWeek||1),teams=league.currentTeams||[];
  const done=(league.completedCurrentMatchups||[]).filter(g=>Number(g.matchup_period)===week);
  const scheduled=(league.currentSeasonMatchups||[]).filter(g=>Number(g.matchup_period)===week);
  const facts=buildDiscoveryFacts(league),stocks=buildFranchiseStock(league);
  const champion=getCompletedSeasonChampion(league);
  const leagueStories=buildAroundLeagueStories(league);
  const phase=champion?"Season complete":week>Number(league.regularSeasonMatchupCount||Infinity)?"Postseason":"Regular season";
  const milestones=[...careerMilestones(league).values()].filter(s=>teams.some(t=>Number(t.owner_id)===s.ownerId)).map(s=>({...s,target:(Math.floor(s.wins/25)+1)*25})).map(s=>({...s,distance:s.target-s.wins})).sort((a,b)=>a.distance-b.distance).slice(0,3);
  return <main className="page-shell">
    <NflLogoRibbon ownerNames={Object.fromEntries(teams.map(t=>[t.espn_team_id,t.owner_name]))}/>
    <header className="owners-hero dp-home-hero" style={{display:"flex",alignItems:"center",gap:14}}><Image src="/dirty-p-logo.png" width={76} height={76} alt="" priority/><div><p className="eyebrow">PEARLAND, TEXAS · EST. 2014</p><h1>Dirty P Fantasy Football</h1><p>Every season has a story.</p></div></header>
    <DidYouKnow facts={facts} preferenceScope="home"/>
    <HomeCategory category="season-central" preferenceScope="home" defaultOpen={true} className="section-block" style={{marginTop:20}}><summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">{year} · {phase}</p><h2>Season Central</h2></div><Link href="/season">Full season →</Link></summary><Link href="/season" style={tile}><div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>{[["Current week",week],["Matchups",scheduled.length],["Final",done.length]].map(([label,value])=><div key={label}><span style={{fontSize:12,color:"var(--dp-muted)"}}>{label}</span><strong style={{display:"block",fontSize:26}}>{value}</strong></div>)}</div><p style={{marginBottom:0,fontSize:13}}>Scoreboard, standings, playoff race and live record watch →</p></Link></HomeCategory>
    <HomeCategory category="around-the-league" preferenceScope="home" defaultOpen={false} className="section-block" style={{marginTop:20}}><summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">CURRENT LEAGUE NOTES</p><h2>Around the League</h2></div></summary><article className="dp-panel" style={{padding:16}}>
      {champion&&<p><strong>Season champion.</strong> {champion.name} won the {year} Dirty P championship.</p>}
      {leagueStories.map(s=><p key={s.ownerId}><strong>{s.label}.</strong> {s.body}</p>)}
      {!champion&&!leagueStories.length&&<p>More league storylines will appear as completed results come in.</p>}<Link href="/season">Follow the competition →</Link>
    </article></HomeCategory>

    <FranchiseStock stocks={stocks} compact/>
    {milestones.length>0&&<HomeCategory category="legacy-watch" preferenceScope="home" defaultOpen={false} className="section-block" style={{marginTop:20}}><summary className="section-heading dp-home-category-toggle"><div><p className="eyebrow">CAREER WIN MILESTONES</p><h2>Legacy Watch</h2></div></summary><article className="dp-panel" style={{padding:16}}>{milestones.map(s=><div key={s.ownerId} style={{marginBottom:12}}><div style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:13}}><Link href={"/owners/"+s.ownerId}><strong>{s.name}</strong></Link><span>{s.distance} wins from {s.target}</span></div><div style={{height:7,borderRadius:6,background:"var(--dp-line)",marginTop:6}}><div style={{height:7,borderRadius:6,width:(100*s.wins/s.target)+"%",background:"#34734b"}}/></div></div>)}</article></HomeCategory>}
    <footer className="site-footer"><strong>Dirty P Fantasy Football</strong><span>The League Archive · Est. 2014</span></footer>
  </main>;
}
