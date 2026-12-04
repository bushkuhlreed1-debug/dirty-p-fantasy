// Original owners specifically confirmed by the league commissioner as still playing.
export const ACTIVE_FOUNDERS=["Ryan","Reed","Austin","Tyler","Jacob","Cody","Brent"];
export function foundingOwnerName(name){
 const first=String(name||"").trim().toLowerCase().split(/\s+/)[0];
 const alias={reedo:"reed",plank:"austin",tman:"tyler"};
 return ACTIVE_FOUNDERS.find(n=>n.toLowerCase()===(alias[first]||first))||null;
}
