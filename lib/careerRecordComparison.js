const num=v=>Number(v)||0;
export function buildCareerRecordSnapshots(seasonResults,owners,currentSeason){
 const years=Array.from({length:Math.max(0,num(currentSeason)-2014+1)},(_,i)=>2014+i);
 const results=new Map();
 for(const r of seasonResults||[]){
  const year=num(r.season_year),id=num(r.owner_id),w=num(r.wins),l=num(r.losses),t=num(r.ties);
  if(year<2014||year>num(currentSeason)||w+l+t<=0)continue;
  results.set(id+":"+year,{w,l,t});
 }
 const byOwner={};
 for(const o of owners){
  const id=num(o.id),timeline={};let w=0,l=0,t=0,seasons=0,lastPlayed=null;
  for(const year of years){
   const row=results.get(id+":"+year);
   if(row){w+=row.w;l+=row.l;t+=row.t;seasons++;lastPlayed=year;}
   timeline[year]={w,l,t,seasons,lastPlayed,played:Boolean(row)};
  }
  byOwner[id]=timeline;
 }
 return {years,byOwner};
}
