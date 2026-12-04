import { supabase } from "./supabase";

// Keep the completed season visible throughout the offseason. Never roll past
// an unarchived year, even if a new ESPN season has already been created.
export function calendarFootballSeason(now=new Date()){
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:"America/Chicago",year:"numeric",month:"numeric"}).formatToParts(now);
  const year=Number(parts.find(p=>p.type==="year").value);
  return year;
}
export async function getSeasonSelection(now=new Date()){
  const target=calendarFootballSeason(now);
  const {data,error}=await supabase.from("seasons").select("year").not("champion_owner_id","is",null).order("year",{ascending:false}).limit(1);
  if(error)throw new Error("Cannot determine archived football season: "+error.message);
  const latest=Number(data?.[0]?.year);
  if(!Number.isInteger(latest)||latest<2014)throw new Error("No completed championship archive found");
  const season=Math.min(target,latest+1);
  return {season,latestArchived:latest,previousArchived:latest===season-1};
}
export async function getActiveSeason(now=new Date()){
  return (await getSeasonSelection(now)).season;
}
