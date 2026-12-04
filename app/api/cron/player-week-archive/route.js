import { archivePlayerWeeks } from "../../../../lib/playerWeekArchive";
import { getEspnLeague } from "../../../../lib/espn";
import { revalidateTag } from "next/cache";
export const dynamic="force-dynamic";
export const maxDuration=120;
export async function GET(request){
  if(!process.env.CRON_SECRET||request.headers.get("authorization")!==`Bearer ${process.env.CRON_SECRET}`)return Response.json({error:"Unauthorized"},{status:401});
  try{
    const league=await getEspnLeague();
    const current=Number(league.season);
    const reports=[await archivePlayerWeeks(current)];
    if(current>2026)reports.push(await archivePlayerWeeks(current-1,3));
    if(reports.some(r=>r.saved.length)){revalidateTag("player-week-archive");revalidateTag("season-all-stars");}
    if(reports.some(r=>r.errors.length))console.error("Player week archive incomplete",JSON.stringify(reports));
    return Response.json({reports},{status:reports.some(r=>r.errors.length)?502:200});
  }catch(error){console.error("Player week archive failed",error.message);return Response.json({error:error.message},{status:500});}
}
