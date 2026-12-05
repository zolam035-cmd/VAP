export async function onRequestPost({request,env}) {
  const raw=await request.text();
  const sig=request.headers.get("mux-signature")||"";
  if(!await verifyMuxSignature(raw,sig,env.MUX_WEBHOOK_SECRET)) return new Response("Invalid signature",{status:401});
  let event;try{event=JSON.parse(raw)}catch{return new Response("Bad JSON",{status:400})}
  const d=event.data||{};
  const headers={apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,"Content-Type":"application/json",Prefer:"return=minimal"};
  if(event.type==="video.asset.ready"){
    const playback=(d.playback_ids||[]).find(x=>x.policy==="public")?.id;
    if(!playback)return new Response("No public playback ID",{status:200});
    await fetch(`${env.SUPABASE_URL}/rest/v1/videos?asset_id=eq.${encodeURIComponent(d.id)}`,{method:"PATCH",headers,body:JSON.stringify({playback_id:playback,status:"ready",duration_seconds:d.duration||null,aspect_ratio:d.aspect_ratio||null})});
  } else if(event.type==="video.asset.errored"){
    await fetch(`${env.SUPABASE_URL}/rest/v1/videos?asset_id=eq.${encodeURIComponent(d.id)}`,{method:"PATCH",headers,body:JSON.stringify({status:"errored"})});
  } else if(event.type==="video.upload.asset_created"){
    await fetch(`${env.SUPABASE_URL}/rest/v1/videos?upload_id=eq.${encodeURIComponent(d.id)}`,{method:"PATCH",headers,body:JSON.stringify({asset_id:d.asset_id,status:"processing"})});
  }
  return new Response("ok",{status:200});
}
async function verifyMuxSignature(raw,header,secret){
  if(!secret||!header)return false;
  const parts=Object.fromEntries(header.split(",").map(x=>x.trim().split("=")));
  const timestamp=parts.t,v1=parts.v1;if(!timestamp||!v1)return false;
  if(Math.abs(Date.now()/1000-Number(timestamp))>300)return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(`${timestamp}.${raw}`)));
  const hex=[...sig].map(b=>b.toString(16).padStart(2,"0")).join("");
  return constantTimeEqual(hex,v1);
}
function constantTimeEqual(a,b){if(a.length!==b.length)return false;let out=0;for(let i=0;i<a.length;i++)out|=a.charCodeAt(i)^b.charCodeAt(i);return out===0;}