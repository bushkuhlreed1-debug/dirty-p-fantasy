// Commissioner-confirmed final seasons. Inclusive: retain legitimate history.
const LAST_SEASONS = {"davidwurm":2024};
export function ownerSeasonCutoff(name) {
 const key=String(name||"").toLowerCase().replace(/[^a-z0-9]/g,"");
 return LAST_SEASONS[key]??Infinity;
}
export function ownerPlayedSeason(name,year){return Number(year)<=ownerSeasonCutoff(name);}
