import { getLeagueData } from "../../../../lib/leagueData";
import { getActiveSeason } from "../../../../lib/activeSeason";
import { buildSeasonArchive } from "../../../../lib/seasonArchive";
import { supabaseAdmin } from "../../../../lib/supabaseAdmin";

export const dynamic="force-dynamic";
export const maxDuration=60;

export async function GET(request){
  if(!process.env.CRON_SECRET||request.headers.get("authorization")!==`Bearer ${process.env.CRON_SECRET}`)return Response.json({error:"Unauthorized"},{status:401});
  try{
    const season=await getActiveSeason();
    const key="completed-season-archive:"+season;
    const saved=await supabaseAdmin.from("notification_state").select("state_key").eq("state_key",key).maybeSingle();
    if(saved.error)throw saved.error;
    if(saved.data)return Response.json({season,status:"already archived"});
    const league=await getLeagueData(season);
    const payload=buildSeasonArchive(league);
    if(!payload)return Response.json({season,status:"awaiting official championship"});
    const result=await supabaseAdmin.rpc("archive_dirty_p_season",payload);
    if(result.error)throw result.error;
    return Response.json(result.data);
  }catch(error){
    console.error("Season archive failed",error.message);
    return Response.json({error:error.message||"Archive failed"},{status:500});
  }
}
