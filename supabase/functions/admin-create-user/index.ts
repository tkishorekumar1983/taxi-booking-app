import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={ "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods":"POST, OPTIONS" };
Deno.serve(async req=>{
  const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  try {
    const url=Deno.env.get("SUPABASE_URL")!, anon=Deno.env.get("SUPABASE_ANON_KEY")!, service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const auth=req.headers.get("Authorization"); if(!auth) return json({error:"Authentication required."},401);
    const caller=createClient(url,anon,{global:{headers:{Authorization:auth}}});
    const {data:who,error:whoErr}=await caller.auth.getUser();
    if(whoErr||!who.user) return json({error:"Invalid session."},401);
    const admin=createClient(url,service);
    const {data:profile,error:pErr}=await admin.from("profiles").select("role").eq("id",who.user.id).single();
    if(pErr||profile?.role!=="admin") return json({error:"Administrator access required."},403);
    const b=await req.json();
    const {action,userId,user_id,full_name,email,password,mobile,gender,dob,age,address,role}=b;
    if(!email||!["admin","user"].includes(role)) return json({error:"Valid email and role are required."},400);
    if(action==="create"){
      if(typeof password!=="string"||password.length<8) return json({error:"Password must be at least 8 characters."},400);
      const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name,user_id}});
      if(error) return json({error:error.message},400);
      const {error:saveErr}=await admin.from("profiles").upsert({id:data.user.id,user_id,full_name,email,role,mobile,gender,dob,age,address});
      if(saveErr){await admin.auth.admin.deleteUser(data.user.id);return json({error:saveErr.message},400);}
      return json({success:true,userId:data.user.id});
    }
    if(action==="update"&&userId){
      const authUpdates:Record<string,unknown>={email,user_metadata:{full_name,user_id}};
      if(password){if(password.length<8)return json({error:"Password must be at least 8 characters."},400);authUpdates.password=password;}
      const {error:authErr}=await admin.auth.admin.updateUserById(userId,authUpdates);
      if(authErr)return json({error:authErr.message},400);
      const {error:saveErr}=await admin.from("profiles").update({user_id,full_name,email,role,mobile,gender,dob,age,address}).eq("id",userId);
      if(saveErr)return json({error:saveErr.message},400);
      return json({success:true});
    }
    return json({error:"Unsupported action."},400);
  } catch(e) { return json({error:e instanceof Error?e.message:"Unexpected server error."},500); }
});
