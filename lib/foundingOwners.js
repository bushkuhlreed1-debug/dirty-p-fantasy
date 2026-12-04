// Original league members, including active and former owners.
export const ACTIVE_FOUNDERS=["Ryan","Reed","Austin","Tyler","Jacob","Cody","Brent"];
export const FORMER_FOUNDERS=["David","Devin","Grant"];
export const FOUNDERS=[...ACTIVE_FOUNDERS,...FORMER_FOUNDERS];
export function foundingOwnerName(name){
 const first=String(name||"").trim().toLowerCase().split(/\s+/)[0];
 const alias={reedo:"reed",plank:"austin",tman:"tyler"};
 return FOUNDERS.find(n=>n.toLowerCase()===(alias[first]||first))||null;
}
