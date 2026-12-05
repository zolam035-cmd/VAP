export async function onRequestPost({request,env}) {
  try {
    const auth=request.headers.get("Authorization")||"";
    if(!auth.startsWith("Bearer ")) return json({error:"Sign in required"},401);
    const token=auth.slice(7);
    const userRes=await fetch(`${env.SUPABASE_URL}/auth/v1/user`,{headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${token}`}});
    if(!userRes.ok) return json({error:"Invalid session"},401);
    const user=await userRes.json();
    const body=await request.json();
    const title=String(body.title||"VAP video").slice(0,120);
    const caption=String(body.caption||title).slice(0,500);
    const tags=Array.isArray(body.tags)?body.tags.map(x=>String(x).replace(/[^a-zA-Z0-9_]/g,"").slice(0,30)).filter(Boolean).slice(0,10):[];
    const basic= btoa(`${env.MUX_TOKEN_ID}:${env.MUX_TOKEN_SECRET}`);
    const muxRes=await fetch("https://api.mux.com/video/v1/uploads",{method:"POST",headers:{Authorization:`Basic ${basic}`,"Content-Type":"application/json"},body:JSON.stringify({cors_origin:env.APP_ORIGIN,new_asset_settings:{playback_policies:["public"],video_quality:"basic",meta:{title,creator_id:user.id}}})});
    const mux=await muxRes.json();
    if(!muxRes.ok) return json({error:"Mux upload creation failed",detail:mux.error?.messages||mux.error||null},502);
    const insert=await fetch(`${env.SUPABASE_URL}/rest/v1/videos`,{method:"POST",headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({user_id:user.id,title,caption,tags,upload_id:mux.data.id,status:"processing"})});
    if(!insert.ok){const t=await insert.text();return json({error:"Could not save upload record",detail:t},500);}
    return json({uploadUrl:mux.data.url,uploadId:mux.data.id},200);
  } catch(e){return json({error:e.message||"Unexpected error"},500);}
}
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}})}