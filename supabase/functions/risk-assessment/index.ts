import { createClient } from "npm:@supabase/supabase-js@2";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const mintPattern=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:cors});
const unknown=(reason:string)=>({status:"unknown",reason});
const known=(value:unknown,observedAt:string)=>({status:"known",value,observedAt});
function envMap(name:string):Record<string,unknown>{try{return JSON.parse(Deno.env.get(name)??"{}")}catch{return {}}}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const auth=req.headers.get("Authorization");
 const keys=envMap("SUPABASE_PUBLISHABLE_KEYS");
 const apikey=req.headers.get("apikey")??(typeof keys.default==="string"?keys.default:"");
 if(!auth?.startsWith("Bearer ")||!apikey)return reply(401,{error:"user_authentication_required"});
 let body:unknown;try{body=await req.json()}catch{return reply(400,{error:"invalid_json"})}
 const mint=body&&typeof body==="object"&&"mintAddress" in body?(body as {mintAddress?:unknown}).mintAddress:null;
 if(typeof mint!=="string"||!mintPattern.test(mint))return reply(400,{error:"invalid_solana_mint_address"});
 const url=Deno.env.get("SUPABASE_URL");
 const secrets=envMap("SUPABASE_SECRET_KEYS");
 const secret=typeof secrets.default==="string"?secrets.default:Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!secret)return reply(503,{error:"server_persistence_credentials_unavailable"});
 const userClient=createClient(url,apikey,{global:{headers:{Authorization:auth}},auth:{autoRefreshToken:false,persistSession:false}});
 const {data:authData,error:authError}=await userClient.auth.getUser(auth.slice(7));
 if(authError||!authData.user)return reply(401,{error:"invalid_user_session"});
 const admin=createClient(url,secret,{auth:{autoRefreshToken:false,persistSession:false}});
 const {error:tokenError}=await admin.from("tokens").upsert({mint_address:mint,updated_at:new Date().toISOString()},{onConflict:"mint_address"});
 if(tokenError)return reply(500,{error:"token_reference_persistence_failed"});
 const headers={Authorization:auth,apikey:String(apikey),"Content-Type":"application/json"};
 async function call(slug:string):Promise<Record<string,unknown>|null>{
  try{const r=await fetch(url+"/functions/v1/"+slug,{method:"POST",headers,body:JSON.stringify({mintAddress:mint}),signal:AbortSignal.timeout(16000)});if(!r.ok)return null;const j:unknown=await r.json();return j&&typeof j==="object"?j as Record<string,unknown>:null}catch{return null}
 }
 const [market,authority,holders]=await Promise.all([call("market-snapshot"),call("solana-mint-authority"),call("solana-holder-sample")]);
 const md=market?.data&&typeof market.data==="object"?market.data as Record<string,unknown>:null;
 const observed=typeof md?.observedAt==="string"?md.observedAt:null;
 const ae=authority?.evidence&&typeof authority.evidence==="object"?authority.evidence as Record<string,unknown>:{};
 const ma=ae.mintAuthorityRenounced&&typeof ae.mintAuthorityRenounced==="object"?ae.mintAuthorityRenounced as Record<string,unknown>:{};
 const fa=ae.freezeAuthorityRenounced&&typeof ae.freezeAuthorityRenounced==="object"?ae.freezeAuthorityRenounced as Record<string,unknown>:{};
 const authorityTime=typeof authority?.observedAt==="string"?authority.observedAt:"";
 const mintAuth=ma.status==="known"&&typeof ma.value==="boolean"?known(ma.value,String(ma.observedAt??authorityTime)):unknown("mint authority evidence unavailable");
 const freezeAuth=fa.status==="known"&&typeof fa.value==="boolean"?known(fa.value,String(fa.observedAt??authorityTime)):unknown("freeze authority evidence unavailable");
 const liquidity=typeof md?.liquidityUsd==="number"&&observed?known(md.liquidityUsd,observed):unknown("market liquidity unavailable");
 const volume=typeof md?.volume24hUsd==="number"&&observed?known(md.volume24hUsd,observed):unknown("24h volume unavailable");
 const age=unknown("token creation time has not been independently verified");
 const top10=unknown("full wallet-level top-10 concentration is unavailable; largest-account sample is incomplete");
 const lp=unknown("LP lock or burn evidence is not integrated");
 const now=new Date(),nowMs=now.getTime(),reasons:string[]=[],warnings:string[]=[];
 function read(label:string,e:Record<string,unknown>):number|boolean|undefined{
  if(e.status!=="known"){reasons.push(label+": unavailable ("+String(e.reason??"unknown")+")");return}
  const t=Date.parse(String(e.observedAt??""));
  if(!Number.isFinite(t)||t>nowMs||nowMs-t>300000){reasons.push(label+": evidence timestamp invalid or stale");return}
  return e.value as number|boolean;
 }
 const m=read("Mint authority",mintAuth),f=read("Freeze authority",freezeAuth),l=read("Liquidity",liquidity),v=read("24h volume",volume);
 read("Token age",age);read("Top-10 holder concentration",top10);const lpValue=read("LP lock/burn status",lp);
 if(m===false)reasons.push("Mint authority is still active");
 if(f===false)reasons.push("Freeze authority is still active");
 if(lpValue===false)reasons.push("LP is not confirmed locked or burned");
 if(typeof l==="number"&&(!Number.isFinite(l)||l<25000))reasons.push("Liquidity below minimum of $25,000");
 if(typeof v==="number"&&(!Number.isFinite(v)||v<50000))reasons.push("24h volume below minimum of $50,000");
 const score=Math.round([typeof l==="number"?Math.min(25,l/25000*15):0,typeof v==="number"?Math.min(20,v/50000*12):0,0,0,m===true&&f===true&&lpValue===true?20:0].reduce((a,b)=>a+b,0));
 const status=reasons.length?"BLOCKED":warnings.length?"REVIEW":"PASS";
 const evidence={market:market??{error:"market_snapshot_unavailable"},authority:authority??{error:"mint_authority_check_unavailable"},holders:holders??{error:"holder_sample_unavailable"},tokenAgeMinutes:age,top10HolderPct:top10,lpLockedOrBurned:lp,limitations:["Pair age is not token creation age.","Largest-account sample is not full wallet-level holder concentration.","LP lock/burn status is not integrated."]};
 const snapshotId=typeof market?.snapshotId==="string"?market.snapshotId:null;
 const {data:saved,error:saveError}=await admin.from("risk_assessments").insert({user_id:authData.user.id,mint_address:mint,snapshot_id:snapshotId,ruleset_version:"0.1.0",status,score,reasons,warnings,evidence,assessed_at:now.toISOString()}).select("id,status,score,reasons,warnings,assessed_at").single();
 if(saveError||!saved)return reply(500,{error:"risk_assessment_persistence_failed"});
 return reply(200,{assessment:saved,evidence,persisted:true,tradeAuthorized:false,disclaimer:"Evidence assessment only; not a security audit or trade authorization."});
});