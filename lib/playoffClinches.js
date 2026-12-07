import { canonicalNflTeam } from "./nflGameScores";

const numberOrNull=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
const isFinal=g=>g.completed===true||g.is_final===true||["HOME","AWAY","TIE"].includes(String(g.winner||"").toUpperCase());

function settledLiveScore(team,scores,nflGames){
  const data=scores.get(Number(team.espn_team_id));
  const total=numberOrNull(data?.currentPoints);
  const starters=data?.startingLineup||data?.starters||[];
  if(total===null||starters.length<8||new Set(starters.map(p=>p.playerId||p.id)).size!==starters.length)return null;
  let sum=0;
  for(const p of starters){
    const actual=numberOrNull(p.actualPoints??p.currentPoints);
    const code=canonicalNflTeam(p.nflTeam);
    if(actual===null||!code||nflGames[code]?.state!=="post")return null;
    sum+=actual;
  }
  return Math.abs(sum-total)<0.011?total:null;
}


// Conservative practical ranges, not mathematical bounds. Only use for a
// final-week live clinch estimate, never an official guaranteed berth.
function liveRange(team,scores,nflGames){
  const data=scores.get(Number(team.espn_team_id)),total=numberOrNull(data?.currentPoints);
  const starters=data?.startingLineup||data?.starters||[];
  if(total===null||starters.length!==9||new Set(starters.map(p=>p.playerId||p.id)).size!==9)return null;
  let low=total,high=total,finishedSum=0,knownSum=0;
  for(const p of starters){
    const state=nflGames[canonicalNflTeam(p.nflTeam)]?.state;
    const actual=numberOrNull(p.actualPoints??p.currentPoints);
    if(!["pre","in","post"].includes(state))return null;
    if(state==="post"){if(actual===null)return null;finishedSum+=actual;knownSum+=actual;continue;}
    if(state==="in"&&actual===null)return null;
    const current=actual??0;knownSum+=current;
    const pos=String(p.position||p.slot||"").toUpperCase();
    const bounds=pos==="K"?[-8,24]:/D\/ST|DST/.test(pos)?[-15,40]:pos==="QB"?[-20,70]:/^(RB|WR|TE)$/.test(pos)?[-6,65]:null;
    if(!bounds)return null;
    low+=Math.min(bounds[0],current)-current;high+=Math.max(bounds[1],current)-current;
  }
  if(Math.abs(knownSum-total)>0.011)return null;
  return {low,high};
}

 // Determine actual berth guarantees without using ESPN's playoff badge or projected odds.
 // Dirty P uses two division winners and two wild cards.
 export function clinchedOwners(league, week = league.currentWeek, liveScores = new Map(), nflGames = {}, practical = false) {
   const teams=league.currentTeams||[], end=Number(league.regularSeasonMatchupCount), slots=Number(league.playoffTeamCount);
   if(!end||slots!==4||teams.length<=slots||league.unmatchedEspnOwners?.length)return [];
   const ids=teams.map((_,i)=>i), index=new Map(teams.map((t,i)=>[Number(t.owner_id),i])), divisions=new Map();
   if(index.size!==teams.length||index.has(0)||index.has(NaN))return [];
   for(const i of ids){
     const d=teams[i].division_id;
     if(d==null||d==="")return [];
     const k=String(d);if(!divisions.has(k))divisions.set(k,[]);divisions.get(k).push(i);
   }
   if(divisions.size!==2)return [];
   const groups=[...divisions.values()], rows=ids.map(()=>({record:0,pf:0,lo:0,hi:0})), seen=ids.map(()=>new Set()), pending=[];
   const schedule=[...new Map((league.currentSeasonMatchups||[]).filter(g=>!g.is_playoff&&!g.is_consolation&&!g.is_championship&&!g.is_third_place&&Number(g.matchup_period)>0&&Number(g.matchup_period)<=end&&index.has(Number(g.home_owner_id))&&index.has(Number(g.away_owner_id))&&Number(g.home_owner_id)!==Number(g.away_owner_id)).map(g=>[[Number(g.matchup_period),...[Number(g.home_owner_id),Number(g.away_owner_id)].sort((a,b)=>a-b)].join(":"),g])).values()];
   let usedLive=false,usedPractical=false;
   const unresolved=new Set();
   for(const g of schedule){
     const h=index.get(Number(g.home_owner_id)),a=index.get(Number(g.away_owner_id)),w=Number(g.matchup_period);
     if(seen[h].has(w)||seen[a].has(w))return [];
     seen[h].add(w);seen[a].add(w);
     let hs=numberOrNull(g.home_score),as=numberOrNull(g.away_score),winner=String(g.winner||"").toUpperCase();
     if(!isFinal(g)){
       // Live scoring can settle a matchup once BOTH complete starting lineups
       // have finished their NFL games and their actual totals reconcile.
       const singleWeek=(g.scoring_period_start==null||Number(g.scoring_period_start)===w)&&(g.scoring_period_end==null||Number(g.scoring_period_end)===w);
       if(w!==Number(week)||!singleWeek){pending.push({h,a});unresolved.add(h);unresolved.add(a);continue;}
       hs=settledLiveScore(teams[h],liveScores,nflGames);
       as=settledLiveScore(teams[a],liveScores,nflGames);
       if((hs===null||as===null)&&practical&&Number(week)===end){
         const hr=liveRange(teams[h],liveScores,nflGames),ar=liveRange(teams[a],liveScores,nflGames);
         if(hr&&ar){
           usedPractical=true;
           rows[h].lo+=hr.low;rows[h].hi+=hr.high;rows[a].lo+=ar.low;rows[a].hi+=ar.high;
           if(hr.low>ar.high+.01||ar.low>hr.high+.01){
             rows[h].record+=hr.low>ar.high?1:0;rows[a].record+=ar.low>hr.high?1:0;
           }else pending.push({h,a});
           continue;
         }
       }
       if(hs===null||as===null){pending.push({h,a});unresolved.add(h);unresolved.add(a);continue;}
       usedLive=true;
       winner=Math.abs(hs-as)<0.005?"TIE":hs>as?"HOME":"AWAY";
     }
     if(hs===null||as===null||!["HOME","AWAY","TIE"].includes(winner))return [];
     rows[h].pf+=hs;rows[a].pf+=as;rows[h].lo+=hs;rows[h].hi+=hs;rows[a].lo+=as;rows[a].hi+=as;
     rows[h].record+=winner==="HOME"?1:winner==="TIE"?.5:0;
     rows[a].record+=winner==="AWAY"?1:winner==="TIE"?.5:0;
   }
   if(seen.some(s=>s.size!==end))return [];
   const pfRule=/TOTAL_POINTS|POINTS_FOR|POINTS_SCORED/.test(String(league.playoffSeedingRule||"").toUpperCase());
   const pendingOwners=new Set(pending.flatMap(g=>[g.h,g.a]));
   const compare=(a,b)=>rows[a].record-rows[b].record||(pfRule&&(
     practical&&!unresolved.has(a)&&!unresolved.has(b)||!pendingOwners.has(a)&&!pendingOwners.has(b)
   )?(rows[a].lo>rows[b].hi+.005?1:rows[b].lo>rows[a].hi+.005?-1:0):0);
   const guaranteed=new Set(ids);
   function check(){
     const leaders=groups.map(group=>group.filter(i=>group.every(j=>compare(i,j)>=0)));
     // Consider every possible division winner, then assume any unresolved
     // wild-card tiebreak can go against the target.
     for(const a of leaders[0])for(const b of leaders[1]){
       for(const i of [...guaranteed]){
         if(i===a||i===b)continue;
         if(ids.filter(j=>j!==i&&j!==a&&j!==b&&compare(j,i)>=0).length>=slots-2)guaranteed.delete(i);
       }
     }
   }
   if(pending.length<=9){
     function visit(k){
       if(!guaranteed.size)return;
       if(k===pending.length){check();return;}
       const {h,a}=pending[k];
       for(const x of [0,.5,1]){
         rows[h].record+=x;rows[a].record+=1-x;visit(k+1);rows[h].record-=x;rows[a].record-=1-x;
       }
     }
     visit(0);
   }else{
     // Safe early-season bound; never call an unresolved tie a clinch.
     const left=ids.map(()=>0);for(const g of pending){left[g.h]++;left[g.a]++;}
     for(const i of ids){
       const group=groups.find(g=>g.includes(i));
       const winsDivision=group.every(j=>j===i||rows[i].record>rows[j].record+left[j]);
       const guaranteedWild=ids.filter(j=>j!==i&&rows[j].record+left[j]>=rows[i].record).length<slots-2;
       if(!winsDivision&&!guaranteedWild)guaranteed.delete(i);
     }
   }
   // Once the real semifinal bracket exists it is authoritative, including
   // leagues with a non-PF or unavailable tiebreak rule.
   const bracket=new Set();
   if(!pending.length&&Number(league.currentWeek)>end){
     for(const g of league.currentSeasonMatchups||[]){
       if(Number(g.matchup_period)===end+1&&g.is_playoff&&!g.is_consolation&&!g.is_third_place&&index.has(Number(g.home_owner_id))&&index.has(Number(g.away_owner_id))&&Number(g.home_owner_id)!==Number(g.away_owner_id)){
         bracket.add(index.get(Number(g.home_owner_id)));bracket.add(index.get(Number(g.away_owner_id)));
       }
     }
   }
   const official=bracket.size===slots;
   return [...(official?bracket:guaranteed)].map(i=>({ownerId:Number(teams[i].owner_id),name:teams[i].owner_name||(league.owners||[]).find(o=>Number(o.id)===Number(teams[i].owner_id))?.name||"Owner",basis:official?"official bracket":usedPractical?"practical live clinch":usedLive?"completed live scoring":pending.length?"mathematically guaranteed":"final regular-season results"}));
 }
