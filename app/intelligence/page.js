import {getLeagueData} from "../../lib/leagueData";
import {buildResearchData,buildDiscoveryFacts,buildFranchiseStock} from "../../lib/discoveryResearch";
import DidYouKnow from "../components/DidYouKnow";
import ResearchConsole from "./ResearchConsole";
export const dynamic="force-dynamic";
export default async function Intelligence(){let league;try{league=await getLeagueData();}catch(e){return <main className="page-shell"><h1>Dirty P Intelligence</h1><p>{e.message}</p></main>;}return <main className="page-shell"><section className="owners-hero"><div><p className="eyebrow">DIRTY P RESEARCH DEPARTMENT</p><h1>Dirty P Intelligence</h1><p>Discover the stories hidden in the league archive since 2014.</p></div></section><ResearchConsole data={buildResearchData(league)} stocks={buildFranchiseStock(league)}/><DidYouKnow facts={buildDiscoveryFacts(league)}/><footer className="site-footer">Dirty P Fantasy Football · Est. 2014</footer></main>;}
