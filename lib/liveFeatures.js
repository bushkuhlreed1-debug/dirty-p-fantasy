import { careerWinWatches } from "./careerMilestones";

// Live Record Watch and playoff-race model. All records come from Dirty P's
// historical database. Playoff changes are *model estimates*, not ESPN odds.

const num = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const val = v => num(v) ?? 0;
const round = v => Number(v.toFixed(1));

function regular(game) {
  const type = String(game?.matchup_type || "").toLowerCase();
  const tier = String(game?.playoff_tier || "").toLowerCase();
  return !game?.is_playoff && !game?.is_consolation &&
    !game?.is_championship && !game?.is_third_place &&
    !/playoff|championship|semi.?final|third.?place|consolation|loser|toilet/.test(type) &&
    !/winner|championship|consolation|loser|toilet/.test(tier);
}

function actualScore(game, ownerId) {
  if (Number(game?.home_owner_id) === ownerId) return num(game.home_score);
  if (Number(game?.away_owner_id) === ownerId) return num(game.away_score);
  return null;
}
function final(game) {
  return game?.completed === true || game?.is_final === true ||
    ["HOME","AWAY","TIE"].includes(String(game?.winner || "").toUpperCase());
}
function liveTotal(ownerId, game, teams, scores, projected = false) {
  const team = teams.get(ownerId);
  const live = scores.get(Number(team?.espn_team_id));
  const current = num(projected ? live?.liveProjectedPoints : live?.currentPoints);
  return current ?? (!projected && final(game) ? actualScore(game,ownerId) : null);
}

export function buildRecordWatches(league, week, liveScores) {
  const history = (league.historicalMatchups || []).filter(g =>
    regular(g) && num(g.home_score) !== null && num(g.away_score) !== null &&
    (num(g.home_score) > 0 || num(g.away_score) > 0));
  if (!history.length) return [];

  const ownerNames = new Map((league.owners || []).map(o => [Number(o.id),o.name]));
  const teamMap = new Map((league.currentTeams || []).map(t => [Number(t.owner_id),t]));
  const seasonResults = (league.historicalSeasonResults || []).filter(x => num(x.points_for) !== null);

  let weeklyRecord = null, marginRecord = null, seasonRecord = null;
  for (const game of history) {
    for (const id of [Number(game.home_owner_id),Number(game.away_owner_id)]) {
      const pts = actualScore(game,id);
      if (pts !== null && (!weeklyRecord || pts > weeklyRecord.pts))
        weeklyRecord = {pts, owner:ownerNames.get(id)||"Past owner",year:game.season_year,week:game.matchup_period};
    }
    const gap = Math.abs(val(game.home_score)-val(game.away_score));
    if (gap>0 && (!marginRecord || gap>marginRecord.pts)) {
      const winner = val(game.home_score)>val(game.away_score)?game.home_owner_id:game.away_owner_id;
      marginRecord = {pts:gap,owner:ownerNames.get(Number(winner))||"Past owner",year:game.season_year};
    }
  }
  for (const row of seasonResults) {
    const pts = num(row.points_for);
    if (pts!==null && (!seasonRecord || pts>seasonRecord.pts))
      seasonRecord={pts,owner:ownerNames.get(Number(row.owner_id))||"Past owner",year:row.season_year};
  }
  const activeGames = (league.currentSeasonMatchups || []).filter(g =>
    Number(g.matchup_period)===Number(week) && regular(g));
  const watches = [];

  if (weeklyRecord) for (const g of activeGames) {
    for (const id of [Number(g.home_owner_id),Number(g.away_owner_id)]) {
      const actual = liveTotal(id,g,teamMap,liveScores);
      const projected = liveTotal(id,g,teamMap,liveScores,true);
      if (actual===null || (actual<weeklyRecord.pts-20 && (projected===null || projected<weeklyRecord.pts-15))) continue;
      const name=ownerNames.get(id)||"An owner";
      watches.push({ownerId:id,kind:"week",label:"HIGHEST WEEKLY SCORE",title:name+" is chasing the weekly scoring record",
        description:(final(g)?"Final score":"Live score")+" vs "+weeklyRecord.owner+"'s "+weeklyRecord.year+" Week "+weeklyRecord.week+" record",
        current:round(actual),record:round(weeklyRecord.pts),
        distance:round(Math.max(0,weeklyRecord.pts-actual)),surpassed:actual>weeklyRecord.pts,reached:actual>=weeklyRecord.pts,
        final:final(g),urgency:Math.abs(weeklyRecord.pts-(projected??actual))});
    }
  }

  if (marginRecord) for(const g of activeGames) {
    const home=Number(g.home_owner_id), away=Number(g.away_owner_id);
    const h=liveTotal(home,g,teamMap,liveScores), a=liveTotal(away,g,teamMap,liveScores);
    const hp=liveTotal(home,g,teamMap,liveScores,true), ap=liveTotal(away,g,teamMap,liveScores,true);
    if (h===null || a===null) continue;
    const margin=Math.abs(h-a), projectedGap=hp!==null&&ap!==null?Math.abs(hp-ap):margin;
    if (margin < marginRecord.pts-12 && projectedGap < marginRecord.pts-10) continue;
    const leader= h>=a?home:away;
    watches.push({ownerId:leader,kind:"margin",label:"LARGEST WIN MARGIN",title:(ownerNames.get(leader)||"An owner")+" is approaching the blowout record",
      description:"Matchup margin vs the all-time "+round(marginRecord.pts)+"-point win",
      current:round(margin),record:round(marginRecord.pts),distance:round(Math.max(0,marginRecord.pts-margin)),
      surpassed:margin>marginRecord.pts,reached:margin>=marginRecord.pts,final:final(g),urgency:Math.abs(marginRecord.pts-projectedGap)});
  }

  if (seasonRecord) for(const team of (league.currentTeams||[])) {
    const pts=num(team.points_for);
    if(pts===null || pts<seasonRecord.pts-35) continue;
    const name=ownerNames.get(Number(team.owner_id))||"An owner";
    watches.push({ownerId:Number(team.owner_id),kind:"season",label:"SEASON POINTS RECORD",title:name+" is nearing the season points record",
      description:"Current season points vs "+seasonRecord.owner+"'s "+seasonRecord.year+" mark",
      current:round(pts),record:round(seasonRecord.pts),distance:round(Math.max(0,seasonRecord.pts-pts)),
      surpassed:pts>seasonRecord.pts,reached:pts>=seasonRecord.pts,final:false,urgency:Math.abs(seasonRecord.pts-pts)});
  }
  // Match the archive's consecutive regular-season game definition, including
  // streaks spanning seasons. Official results alone extend a streak.
  const histories = new Map();
  const currentFinal = (league.currentSeasonMatchups || []).filter(g => regular(g) && final(g));
  const ordered = [...history,...currentFinal.map(g=>({...g,season_year:league.currentSeason}))].sort((a,b)=>Number(a.season_year)-Number(b.season_year)||Number(a.matchup_period)-Number(b.matchup_period));
  const streaks = new Map();
  let winRecord=0, winHolder=null;
  const currentSeason=Number(league.currentSeason);
  const unique=new Set();
  const pastWins=new Map(), seasonWins=new Map();
  for(const g of ordered){
    const ids=[Number(g.home_owner_id),Number(g.away_owner_id)];
    const key=[g.season_year,g.matchup_period,...ids.slice().sort((a,b)=>a-b)].join(":");
    if(unique.has(key))continue;
    unique.add(key);
    const winner=String(g.winner||"").toUpperCase();
    const hs=num(g.home_score), as=num(g.away_score);
    if(hs===null||as===null)continue;
    const winning=winner==="HOME"?ids[0]:winner==="AWAY"?ids[1]:winner==="TIE"?null:hs>as?ids[0]:as>hs?ids[1]:null;
    for(const id of ids){
      if(winning===id && Number(g.season_year)<currentSeason){
        pastWins.set(id,(pastWins.get(id)||0)+1);
        const k=Number(g.season_year)+":"+id;
        seasonWins.set(k,(seasonWins.get(k)||0)+1);
      }
      const count=winning===id?(streaks.get(id)||0)+1:0;
      streaks.set(id,count);
      if(Number(g.season_year)<currentSeason && count>winRecord){winRecord=count;winHolder=id;}
      histories.set(id,Number(g.season_year));
    }
  }
  if(winRecord>0) for(const [id,count] of streaks){
    if(!teamMap.has(id)||histories.get(id)!==currentSeason||count<winRecord-2||count===0)continue;
    const name=ownerNames.get(id)||"An owner";
    watches.push({ownerId:id,kind:"win-streak",unit:"wins",label:"REGULAR-SEASON WIN STREAK",
      title:name+(count===winRecord?" ties the archive win-streak record":count>winRecord?" surpasses the archive win-streak record":" is chasing the win-streak record"),
      description:"Consecutive official regular-season wins · archive record: "+(ownerNames.get(winHolder)||"Past owner"),
      current:count,record:winRecord,distance:Math.max(0,winRecord-count),surpassed:count>winRecord,final:true,urgency:Math.abs(winRecord-count)});
  }
  // Use official standings for this season's milestones, not live projections.
  const end=Number(league.regularSeasonMatchupCount);
  const mostWins=Math.max(0,...seasonWins.values());
  const milestones=[];
  if(end>0 && !league.unmatchedEspnOwners?.length) for(const team of (league.currentTeams||[])){
    const id=Number(team.owner_id), name=ownerNames.get(id)||"An owner";
    const wins=num(team.wins), losses=num(team.losses), ties=num(team.ties)??0;
    if(wins===null||losses===null)continue;
    const remaining=end-wins-losses-ties;
    if(remaining<0)continue;
    const opponentGames=(league.currentSeasonMatchups||[]).filter(g=>regular(g)&&!final(g)&&Number(g.matchup_period)<=end&&[Number(g.home_owner_id),Number(g.away_owner_id)].includes(id)).sort((a,b)=>Number(a.matchup_period)-Number(b.matchup_period));
    const opponents=opponentGames.map(g=>"W"+g.matchup_period+" vs "+(ownerNames.get(Number(g.home_owner_id)===id?Number(g.away_owner_id):Number(g.home_owner_id))||"Opponent").split(" ")[0]).join(" · ");
    if(losses===0&&ties===0&&wins>=Math.max(1,end-3)){
      milestones.push({ownerId:id,kind:"perfection",unit:"wins",label:"ROAD TO PERFECTION",
        title:name+" · "+wins+"–0",description:(remaining===0?"Undefeated regular season complete":"Chasing a perfect "+end+"–0 regular season")+(opponents?" · "+opponents:""),
        current:wins,record:end,targetLabel:"Perfect season",distance:remaining,final:true,
        status:remaining===0?"Undefeated regular season complete!":remaining+" "+(remaining===1?"win":"wins")+" from perfection"});
    }
    if(mostWins>0&&wins+remaining>=mostWins&&wins>=mostWins-3){
      milestones.push({ownerId:id,kind:"season-wins",unit:"wins",label:"SINGLE-SEASON WINS",
        title:name+" is chasing the season wins record",description:"Official regular-season wins",
        current:wins,record:mostWins,distance:Math.max(0,mostWins-wins),surpassed:wins>mostWins,final:true});
    }

  }
  // Only show active chases. Filter before the display cap so completed
  // records cannot crowd out other records still being chased.
  const isActive = watch => !(watch.reached ?? (watch.surpassed || watch.distance === 0));
  return [...milestones.filter(isActive),...careerWinWatches(league),...watches.filter(isActive).sort((a,b)=>a.urgency-b.urgency).slice(0,5)];
}

function seedRandom(seed) {
  let x=seed>>>0;
  return () => {
    x=(x+0x6d2b79f5)>>>0;
    let z=x;z=Math.imul(z^(z>>>15),z|1);
    z^=z+Math.imul(z^(z>>>7),z|61);
    return ((z^(z>>>14))>>>0)/4294967296;
  };
}
function recordProof(base, games, ids, field) {
  const possible=ids.map(()=>null),miss=ids.map(()=>null);
  if(!games.length)return {possible,miss};
  // Record eligibility is monotonic: winning your own games cannot hurt.
  // Independent rival record extremes give conservative search bounds.
  function find(target,wantBerth){
    const prefer=wantBerth?1:-1,rows=base.map(r=>({...r})),other=[];
    for(const g of games){
      if(g.h===target||g.a===target){
        const rival=g.h===target?g.a:g.h;
        rows[target][wantBerth?"wins":"losses"]++;
        rows[rival][wantBerth?"losses":"wins"]++;
      }else other.push(g);
    }
    const left=ids.map(()=>0);
    for(const g of other){left[g.h]++;left[g.a]++;}
    const matches=r=>field(r,null,target,prefer).has(target)===wantBerth;
    function visit(k){
      if(k===other.length)return matches(rows);
      const best=rows.map((r,i)=>({...r,wins:r.wins+(wantBerth?0:left[i]),losses:r.losses+(wantBerth?left[i]:0)}));
      if(!matches(best))return false;
      const worst=rows.map((r,i)=>({...r,wins:r.wins+(wantBerth?left[i]:0),losses:r.losses+(wantBerth?0:left[i])}));
      if(matches(worst))return true;
      // Unknown is not proof of elimination or clinching.
      if(other.length>10)return null;
      const {h,a}=other[k];
      left[h]--;left[a]--;
      let found=false;
      for(const [hk,ak] of [["wins","losses"],["losses","wins"],["ties","ties"]]){
        rows[h][hk]++;rows[a][ak]++;
        const result=visit(k+1);
        rows[h][hk]--;rows[a][ak]--;
        if(result===true){found=true;break;}
        if(result===null)found=null;
      }
      left[h]++;left[a]++;
      return found;
    }
    return visit(0);
  }
  for(const i of ids){possible[i]=find(i,true);miss[i]=find(i,false);}
  return {possible,miss};
}

export function buildPlayoffPulse(league, week, liveScores, weekStarted, nflGames = {}, futureScores = new Map()) {
  const count = Number(league.playoffTeamCount || 4);
  const teams = (league.currentTeams || []).map(t => ({...t}));
  const w = Number(week);
  if (!weekStarted || teams.length <= count || league.unmatchedEspnOwners?.length) return null;
  const index = new Map(teams.map((t,i) => [Number(t.owner_id),i]));
  const all = [...new Map((league.currentSeasonMatchups || []).filter(g => regular(g) &&
    index.has(Number(g.home_owner_id)) && index.has(Number(g.away_owner_id)) &&
    Number(g.home_owner_id) !== Number(g.away_owner_id))
    .map(g => [[Number(g.matchup_period), ...[Number(g.home_owner_id),Number(g.away_owner_id)].sort((a,b)=>a-b)].join(":"),g])).values()];
  const end = Number(league.regularSeasonMatchupCount) || Math.max(0,...all.map(g=>Number(g.matchup_period)));
  if (w > end || !end) return null;
  const schedule = all.filter(g => Number(g.matchup_period) <= end);
  const done = schedule.filter(final);
  const pending = schedule.filter(g => !final(g));
  if (pending.some(g => Number(g.matchup_period) < w)) return null;
  const base = teams.map(t => ({wins:0,losses:0,ties:0,pf:0,pa:0}));
  const head = teams.map(()=>teams.map(()=>({wins:0,games:0})));
  function addResult(rows, matrix, h, a, hs, as, result) {
    rows[h].pf += hs; rows[h].pa += as; rows[a].pf += as; rows[a].pa += hs;
    if (result === 0) { rows[h].ties++; rows[a].ties++; }
    else if (result > 0) { rows[h].wins++; rows[a].losses++; }
    else { rows[a].wins++; rows[h].losses++; }
    if (matrix) {
      matrix[h][a].games++; matrix[a][h].games++;
      matrix[h][a].wins += result === 0 ? .5 : Number(result > 0);
      matrix[a][h].wins += result === 0 ? .5 : Number(result < 0);
    }
  }
  for (const g of done) {
    const h=index.get(Number(g.home_owner_id)), a=index.get(Number(g.away_owner_id));
    const hs=num(g.home_score), as=num(g.away_score);
    if(hs===null||as===null)return null;
    const winner=String(g.winner||"").toUpperCase();
    addResult(base,head,h,a,hs,as,winner==="HOME"?1:winner==="AWAY"?-1:winner==="TIE"?0:Math.sign(hs-as));
  }
  // Rebuild from official results, rather than risk double-counting in-progress
  // fantasy points already included in ESPN's season totals.
  const played=r=>r.wins+r.losses+r.ties;
  const remaining=teams.map(()=>0);
  for(const g of pending){remaining[index.get(Number(g.home_owner_id))]++;remaining[index.get(Number(g.away_owner_id))]++;}
  const complete=base.every((r,i)=>played(r)+remaining[i]===end &&
    r.wins===val(teams[i].wins) && r.losses===val(teams[i].losses) && r.ties===val(teams[i].ties));
  if(!complete)return null;
  const divisions=new Map();
  teams.forEach((t,i)=>{
    if(t.division_id==null||t.division_id==="")return;
    const k=String(t.division_id);
    if(!divisions.has(k))divisions.set(k,[]);
    divisions.get(k).push(i);
  });
  const groups=divisions.size===2 && [...divisions.values()].flat().length===teams.length?[...divisions.values()]:[];
  const ids=teams.map((_,i)=>i);
  const pct=r=>played(r)?(r.wins+.5*r.ties)/played(r):0;
  const rule=String(league.playoffSeedingRule||"").toUpperCase();
  function field(rows,matrix,target=-1,prefer=0,divisionWinners=null){
    function rank(pool){
      const ordered=[...pool].sort((a,b)=>pct(rows[b])-pct(rows[a]));
      const out=[];
      for(let i=0;i<ordered.length;){
        let j=i+1;
        while(j<ordered.length&&Math.abs(pct(rows[ordered[j]])-pct(rows[ordered[i]]))<1e-10)j++;
        const tied=ordered.slice(i,j);
        // For head-to-head use the tied teams' mini-league only when each
        // played the same number of games; otherwise fall back to points.
        const mini=tied.map(a=>tied.reduce((s,b)=>s+(matrix?.[a]?.[b]?.games||0),0));
        const useH2H=matrix && /H2H|HEAD.TO.HEAD/.test(rule) && mini[0]>0 && mini.every(n=>n===mini[0]);
        const hw=a=>tied.reduce((s,b)=>s+matrix[a][b].wins,0);
        tied.sort((a,b)=>{
          if(prefer && (a===target||b===target))return a===target?-prefer:prefer;
          return (useH2H?hw(b)-hw(a):0) ||
            (/POINTS_AGAINST|AGAINST/.test(rule)?rows[b].pa-rows[a].pa:rows[b].pf-rows[a].pf) ||
            rows[b].pf-rows[a].pf || a-b;
        });
        out.push(...tied);i=j;
      }
      return out;
    }
    const leaders=groups.map(g=>rank(g)[0]);
    if(divisionWinners)divisionWinners.push(...leaders);
    return new Set([...leaders,...rank(ids.filter(i=>!leaders.includes(i)))].slice(0,count));
  }
  const historicalSide=i=>({mean:(base[i].pf+3*105)/(played(base[i])+3),sd:24,known:false});
  const gameModels=pending.map(g=>{
    const h=index.get(Number(g.home_owner_id)),a=index.get(Number(g.away_owner_id));
    const current=Number(g.matchup_period)===w;
    const futureMap=futureScores.get(Number(g.matchup_period));
    function futureProjection(i){
      const id=Number(teams[i].espn_team_id);
      const row=futureMap?.get(id)?.futureLineupProjection;
      const currentCount=(liveScores?.get(id)?.startingLineup||[]).length;
      return row && Number(row.total)>0 && row.starterCount>=Math.max(1,currentCount)?Number(row.total):null;
    }
    const hpFuture=current?null:futureProjection(h),apFuture=current?null:futureProjection(a);
    const futureKnown=!current&&hpFuture!==null&&apFuture!==null;
    function side(i){
      const r=base[i],t=teams[i],avg=(r.pf+3*105)/(played(r)+3);
      if(!current)return {mean:futureKnown?(i===h?hpFuture:apFuture):105,sd:24,known:futureKnown};
      const s=current?liveScores?.get(Number(t.espn_team_id)):null;
      const projection=num(s?.liveProjectedPoints),actual=num(s?.currentPoints);
      const starters=s?.startingLineup||s?.starters||[];
      const states=starters.map(p=>nflGames[String(p.nflTeam||"").toUpperCase()]?.state);
      const locked=actual!==null&&states.length>0&&states.every(state=>state==="post");
      if(locked)return {mean:actual,sd:0,known:true};
      if(projection===null)return {mean:avg,sd:24,known:false};
      const unplayed=states.filter(state=>state!=="post").length;
      const scale=states.length?Math.sqrt(unplayed/states.length):1;
      const remainingProjection=actual===null?projection:Math.max(0,projection-actual);
      return {mean:projection,sd:Math.max(2,Math.min(24,24*scale,5+Math.sqrt(remainingProjection)*2.4)),known:true};
    }
    return {h,a,current,futureKnown,hp:side(h),ap:side(a),baselineH:historicalSide(h),baselineA:historicalSide(a)};
  });
  const random=seedRandom(239832+Number(league.currentSeason||2026)+w);
  const normal=()=>Math.sqrt(-2*Math.log(Math.max(1e-12,random())))*Math.cos(2*Math.PI*random());
  const simulate=(s,z)=>s.sd===0?s.mean:Math.round(Math.max(-10,s.mean+s.sd*z)*100)/100;
  const rounds=4000;
  const totals=ids.map(()=>0), projectedTotals=ids.map(()=>0), baselineTotals=ids.map(()=>0);
  const divisionTotals=ids.map(()=>0),projectedDivisionTotals=ids.map(()=>0),baselineDivisionTotals=ids.map(()=>0);
  const wildCardExamples=ids.map(()=>new Map()), wildCardMissExamples=ids.map(()=>new Map());
  const currentGames=gameModels.filter(g=>g.current);
  // Track how each pending matchup's result changes every franchise's simulated playoff path.
  const outcomeImpact=currentGames.map(g=>({g,home:{samples:0,playoff:ids.map(()=>0),division:ids.map(()=>0)},away:{samples:0,playoff:ids.map(()=>0),division:ids.map(()=>0)}}));
  const projectedAvailable=currentGames.length>0&&currentGames.every(g=>g.hp.known&&g.ap.known);
  const projectedRecords=base.map(r=>({...r}));
  const outcomes=new Map(),matchupWins=ids.map(()=>0),matchupTies=ids.map(()=>0);
  for(const g of currentGames){
    if(!g.hp.known||!g.ap.known)continue;
    const result=Math.sign(g.hp.mean-g.ap.mean);
    addResult(projectedRecords,null,g.h,g.a,g.hp.mean,g.ap.mean,result);
    outcomes.set(g.h,result>0?"Win":result<0?"Loss":"Tie");
    outcomes.set(g.a,result<0?"Win":result>0?"Loss":"Tie");
  }
  for(let k=0;k<rounds;k++){
    const rows=base.map(r=>({...r}));
    const matrix=head.map(r=>r.map(x=>({...x})));
    const outcomesThisRound=new Map();
    const baselineRows=base.map(r=>({...r}));
    const baselineMatrix=head.map(r=>r.map(x=>({...x})));
    const projectedRows=projectedAvailable?base.map(r=>({...r})):null;
    const projectedMatrix=projectedAvailable?head.map(r=>r.map(x=>({...x}))):null;
    for(const g of gameModels){
      const hz=normal(),az=normal();
      const hs=simulate(g.hp,hz),as=simulate(g.ap,az);
      const bh=g.current?simulate(g.baselineH,hz):hs,ba=g.current?simulate(g.baselineA,az):as;
      addResult(baselineRows,baselineMatrix,g.h,g.a,bh,ba,Math.sign(bh-ba));
      const result=Math.sign(hs-as);
      addResult(rows,matrix,g.h,g.a,hs,as,result);
      if(g.current){if(result>0)matchupWins[g.h]++;else if(result<0)matchupWins[g.a]++;else {matchupTies[g.h]++;matchupTies[g.a]++;}}
      if(g.current)outcomesThisRound.set(g,result);
      if(projectedAvailable){
        const ph=g.current?g.hp.mean:hs,pa=g.current?g.ap.mean:as;
        addResult(projectedRows,projectedMatrix,g.h,g.a,ph,pa,Math.sign(ph-pa));
      }
    }
    const liveLeaders=[],baselineLeaders=[],projectedLeaders=[];
    const liveField=field(rows,matrix,-1,0,liveLeaders);
    for(const impact of outcomeImpact){
      const outcome=outcomesThisRound.get(impact.g);
      if(!outcome)continue;
      const bucket=outcome>0?impact.home:impact.away;
      bucket.samples++;
      for(const i of liveField)bucket.playoff[i]++;
      for(const i of liveLeaders)bucket.division[i]++;
    }
    const record=r=>r.wins+'–'+r.losses+(r.ties?'–'+r.ties:'');
    if(groups.length)for(const i of ids){
      if(liveField.has(i))continue;
      const leader=liveLeaders.find(j=>groups.some(g=>g.includes(i)&&g.includes(j)));
      const example={record:record(rows[i]),divisionWinner:leader,wildCards:[...liveField].filter(j=>!liveLeaders.includes(j)).map(j=>({i:j,record:record(rows[j])}))};
      const key=JSON.stringify(example), previous=wildCardMissExamples[i].get(key);
      if(previous)previous.count++;else wildCardMissExamples[i].set(key,{...example,count:1});
    }
    for(const i of liveField){
      totals[i]++;
      if(!groups.length||liveLeaders.includes(i))continue;
      const leader=liveLeaders.find(j=>groups.some(g=>g.includes(i)&&g.includes(j)));
      const rivals=ids.filter(j=>j!==i&&!liveLeaders.includes(j)&&pct(rows[j])===pct(rows[i]));
      const beaten=rivals.filter(j=>!liveField.has(j));
      const ahead=ids.filter(j=>j!==i&&!liveLeaders.includes(j)&&liveField.has(j));
      const record=r=>r.wins+"–"+r.losses+(r.ties?"–"+r.ties:"");
      const example={record:record(rows[i]),divisionWinner:leader,
        otherWildCards:ahead.map(j=>({i:j,record:record(rows[j])})),
        tiedOut:beaten.map(j=>({i:j,record:record(rows[j])}))};
      const key=JSON.stringify(example);
      const existing=wildCardExamples[i].get(key);
      if(existing)existing.count++;
      else wildCardExamples[i].set(key,{...example,count:1});
    }
    for(const i of field(baselineRows,baselineMatrix,-1,0,baselineLeaders))baselineTotals[i]++;
    for(const i of liveLeaders)divisionTotals[i]++;
    for(const i of baselineLeaders)baselineDivisionTotals[i]++;
    if(projectedAvailable){
      for(const i of field(projectedRows,projectedMatrix,-1,0,projectedLeaders))projectedTotals[i]++;
      for(const i of projectedLeaders)projectedDivisionTotals[i]++;
    }
  }
  // Exhaustively check late-season record paths for zero-sample wild cards.
  // A tied record is a conditional points-for path, not a probability estimate.
  const conditionalWildCards=ids.map(()=>null);
  if(groups.length && /TOTAL_POINTS|POINTS_FOR|POINTS_SCORED/.test(rule) && !/AGAINST/.test(rule) && gameModels.length<=6){
    const rows=base.map(r=>({...r}));
    const livePF=ids.map(i=>base[i].pf+(currentGames.some(g=>g.h===i||g.a===i)?(num(liveScores?.get(Number(teams[i].espn_team_id))?.currentPoints)??0):0));
    const resultPath=[];
    const record=r=>r.wins+"–"+r.losses+(r.ties?"–"+r.ties:"");
    const equal=(a,b)=>Math.abs(pct(rows[a])-pct(rows[b]))<1e-10;
    function visit(k){
      if(k<gameModels.length){
        const g=gameModels[k];
        for(const result of (g.hp.sd===0&&g.ap.sd===0?[Math.sign(g.hp.mean-g.ap.mean)]:[1,-1,0])){
          const hk=result===1?"wins":result===-1?"losses":"ties",ak=result===1?"losses":result===-1?"wins":"ties";
          rows[g.h][hk]++;rows[g.a][ak]++;
          resultPath.push(result);
          visit(k+1);
          resultPath.pop();rows[g.h][hk]--;rows[g.a][ak]--;
        }
        return;
      }
      const leaderChoices=groups.map(group=>{
        const ranked=[...group].sort((a,b)=>pct(rows[b])-pct(rows[a]));
        return ranked.filter(i=>equal(i,ranked[0]));
      });
      for(const a of leaderChoices[0])for(const b of leaderChoices[1]){
        const leaders=[a,b],pool=ids.filter(i=>!leaders.includes(i)),slots=count-leaders.length;
        if(slots<=0)continue;
        for(const i of pool){
          if(totals[i]-divisionTotals[i]>0)continue;
          const ahead=pool.filter(j=>pct(rows[j])>pct(rows[i])+1e-10);
          if(ahead.length>=slots)continue;
          const tied=pool.filter(j=>j!==i&&equal(i,j)).sort((x,y)=>livePF[y]-livePF[x]);
          const otherWCs=[...ahead,...tied,...pool.filter(j=>pct(rows[j])<pct(rows[i])-1e-10).sort((x,y)=>pct(rows[y])-pct(rows[x])||livePF[y]-livePF[x])].slice(0,slots-1);
          const divisionWinner=leaders.find(j=>groups.some(g=>g.includes(i)&&g.includes(j)));
          const tiedDivision=equal(i,divisionWinner);
          const tiedOut=tied.filter(j=>!otherWCs.includes(j));
          const cost=resultPath.filter(g=>g===0).length*100000+tiedOut.length*1000+(tiedDivision?Math.max(0,livePF[i]-livePF[divisionWinner]):0)+tiedOut.reduce((s,j)=>s+Math.max(0,livePF[j]-livePF[i]),0);
          if(conditionalWildCards[i]&&conditionalWildCards[i].cost<=cost)continue;
          conditionalWildCards[i]={cost,record:record(rows[i]),divisionWinner,tiedDivision,divisionGap:Math.max(0,livePF[i]-livePF[divisionWinner]),otherWildCards:otherWCs.map(j=>({i:j,record:record(rows[j])})),tiedOut:tiedOut.map(j=>({i:j,gap:Math.max(0,livePF[j]-livePF[i])}))};
        }
      }
    }
    visit(0);
  }
  // Prove record-based clinches/eliminations independently of simulations.
  const {possible,miss}=recordProof(base,gameModels,ids,field);
  if(!pending.length){
    const actual=field(base,head);
    ids.forEach(i=>{possible[i]=actual.has(i);miss[i]=!actual.has(i);});
  }
  const owners=new Map((league.owners||[]).map(o=>[Number(o.id),o.name]));
  const movers=teams.map((t,i)=>{
    const espn=num(t.espn_playoff_pct);
    const status=miss[i]===false?"Clinched":possible[i]===false?"Eliminated":"In contention";
    const after=status==="Clinched"?100:status==="Eliminated"?0:Math.max(1,Math.min(99,Math.round(100*totals[i]/rounds)));
    const estimate=n=>status==="Clinched"?100:status==="Eliminated"?0:Math.max(1,Math.min(99,Math.round(100*n/rounds)));
    const before=estimate(baselineTotals[i]);
    const espnOdds=espn===null?null:Math.round(100*Math.max(0,Math.min(1,espn)));
    const example=[...wildCardExamples[i].values()].sort((a,b)=>b.count-a.count)[0];
    const shortName=j=>(owners.get(Number(teams[j].owner_id))||teams[j].owner_name||"Another owner").split(" ")[0];
    let wildCardExplanation=null;
    if(groups.length){
      if(example){
        const other=example.otherWildCards.map(x=>shortName(x.i)+" "+x.record).join(", ");
        const tied=example.tiedOut.map(x=>shortName(x.i)).join(", ");
        wildCardExplanation="Example qualifying finish: "+example.record+
          (example.divisionWinner!=null?"; "+shortName(example.divisionWinner)+" wins the division":"")+
          (other?"; other wild card: "+other:"")+
          (tied?"; wins the standings tiebreaker over "+tied:"")+".";
      }else if(conditionalWildCards[i]){
        const path=conditionalWildCards[i];
        wildCardExplanation="Conditional wild-card path: finish "+path.record+"; "+shortName(path.divisionWinner)+" wins the division"+
          (path.tiedDivision?" on Points For"+(path.divisionGap>0?" (must erase a "+path.divisionGap.toFixed(2)+"-point gap)":""):"")+
          (path.otherWildCards.length?"; other wild card: "+path.otherWildCards.map(x=>shortName(x.i)+" "+x.record).join(", "):"")+
          (path.tiedOut.length?"; beat "+path.tiedOut.map(x=>shortName(x.i)).join(", ")+" on final Points For":"")+
          ". Requires these results and tiebreaks; no qualifying finish was sampled.";
      }else {
        const missExample=[...wildCardMissExamples[i].values()].sort((a,b)=>b.count-a.count)[0];
        wildCardExplanation="No wild-card finish sampled; this alone does not prove elimination.";
        if(missExample){
          const blockers=missExample.wildCards.map(x=>shortName(x.i)+" "+x.record).join(" and ");
          wildCardExplanation+=" Example: "+missExample.record+(missExample.divisionWinner!=null?", "+shortName(missExample.divisionWinner)+" wins the division":"")+(blockers?", "+blockers+" take the wild cards":"")+".";
        }
      }
    }
    return {ownerId:Number(t.owner_id),name:owners.get(Number(t.owner_id))||t.owner_name||"Owner",
      wildCardExplanation, wildCardConditional:Boolean(conditionalWildCards[i]),
      seed:Number(t.playoff_seed||0),before,after,change:after-before,status,espnOdds,
      divisionOdds:groups.length?Math.round(100*divisionTotals[i]/rounds):null,
      wildCardOdds:groups.length?Math.round(100*Math.max(0,totals[i]-divisionTotals[i])/rounds):null,
      wildCardHits:groups.length?Math.max(0,totals[i]-divisionTotals[i]):null,
      divisionBaseline:groups.length?Math.round(100*baselineDivisionTotals[i]/rounds):null,
      divisionIfProjected:groups.length&&projectedAvailable?Math.round(100*projectedDivisionTotals[i]/rounds):null,
      projectedOutcome:outcomes.get(i)||null, projectedRecord:outcomes.has(i)?projectedRecords[i]:null,
      matchupWinPct:outcomes.has(i)?Math.round(100*(matchupWins[i]+.5*matchupTies[i])/rounds):null,
      ifProjected:projectedAvailable?Math.round(100*projectedTotals[i]/rounds):null,
      baselineSource:"Same model without live scoring"};
  }).sort((a,b)=>(a.seed||999)-(b.seed||999)||a.name.localeCompare(b.name));
  const matchupImpact=outcomeImpact.filter(x=>x.home.samples>=50&&x.away.samples>=50).map(x=>({
    homeId:Number(teams[x.g.h].owner_id),awayId:Number(teams[x.g.a].owner_id),
    homeSamples:x.home.samples,awaySamples:x.away.samples,
    owners:ids.map(i=>({ownerId:Number(teams[i].owner_id),playoffHomeWin:Math.round(100*x.home.playoff[i]/x.home.samples),playoffAwayWin:Math.round(100*x.away.playoff[i]/x.away.samples),divisionHomeWin:groups.length?Math.round(100*x.home.division[i]/x.home.samples):null,divisionAwayWin:groups.length?Math.round(100*x.away.division[i]/x.away.samples):null}))
  }));
  return {week:w,count,movers,matchupImpact,runs:rounds,regularSeasonEnd:end,projectedAvailable,futureProjectedGames:gameModels.filter(g=>!g.current&&g.futureKnown).length,futureNeutralGames:gameModels.filter(g=>!g.current&&!g.futureKnown).length};
}
