// POST /api/auth/register — Stage 2 user registration.
//
// Creates the account + a personal organization (owner membership), runs the
// legacy claim when this is the FIRST user on a pre-Stage-2 install (the
// claimer must prove the old studio password when one was configured), issues
// a session cookie, and returns a verification link.
//
// Email delivery: IBISMUH_STUDIO_EMAIL_MODE=console (default) logs + returns the
// link so single-owner installs and the sandbox work without SMTP; the SMTP
// adapter lands in Stage 3 (see ROADMAP Stage 2 deviations).

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import {
  MIN_PASSWORD_LEN,
  createSessionToken,
  hashPassword,
  sessionCookie,
  sweepExpiredSessions,
} from "@/lib/ibismuh/tenant";
import { randomToken, sha256Hex } from "@/lib/ibismuh/crypto";
import { requestLog, REQUEST_ID_HEADER } from "@/lib/ibismuh/log";
import { RegistrationRefusal, withRegistrationAdmission } from "@/lib/ibismuh/claim";
import { getAuthSecret, SESSION_MAX_AGE_SEC } from "@/lib/ibismuh/auth-token";
import { sendMail, linkInResponse } from "@/lib/ibismuh/email";

const bodySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(MIN_PASSWORD_LEN).max(200),
  legacyPassword: z.string().max(200).optional(),
});

const VERIFY_TTL_H = 24;

function slugBase(email: string): string {
  return (
    email.split("@")[0]?.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 24) ||
    "studio"
  );
}

function duplicateEmail(err:unknown):boolean{
  if(!(err instanceof Prisma.PrismaClientKnownRequestError)||err.code!=="P2002")return false;
  const target=err.meta?.target;
  return target==="User_email_key"||(Array.isArray(target)&&target.length===1&&target[0]==="email");
}
function safeFailure(err:unknown):Record<string,string>{
  if(err instanceof Prisma.PrismaClientKnownRequestError&&/^P\d{4}$/.test(err.code))return {category:"database-request",code:err.code};
  if(err instanceof Prisma.PrismaClientInitializationError)return {category:"database-initialization"};
  return {category:"unexpected-registration-failure"};
}

export async function POST(req: NextRequest) {
  // The proxy normally writes this exact UUID; never echo arbitrary inbound
  // header text from a direct caller. Correlate only a sanitized identifier.
  const incoming=req.headers.get(REQUEST_ID_HEADER)??"";
  const requestId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(incoming)?incoming:randomUUID();
  const rlog=requestLog(req,{mod:"auth:register",req:requestId});
  const json=(body:Record<string,unknown>,status:number)=>NextResponse.json(body,{status,headers:{[REQUEST_ID_HEADER]:requestId}});
  let committed=false;
  try {
    if(!getAuthSecret())return json({error:"Registration is unavailable — server authentication is not configured",requestId},503);

    let input:unknown;
    try{input=await req.json();}catch{return json({error:"Malformed registration JSON",requestId},400);}
    const parsed=bodySchema.safeParse(input);
    if(!parsed.success)return json({error:"Enter a valid name, email and a password of at least 8 characters",requestId},400);
    const {name,email,password,legacyPassword}=parsed.data;

    // New-password hashing has no shared state. Do this expensive work
    // outside the registration lock; legacy password proof remains inside.
    const passwordHash=await hashPassword(password),verifyToken=randomToken();
    const orgName=`${name||email.split("@")[0]}'s Studio`;
    const verifyUrl=new URL("/api/auth/verify-email",req.nextUrl.origin);verifyUrl.searchParams.set("token",verifyToken);

    const created=await withRegistrationAdmission(email,legacyPassword,async(tx,claim)=>{
      const user=await tx.user.create({data:{email,passwordHash,name:name??null,emailVerifyTokenHash:sha256Hex(verifyToken),emailVerifyExpiresAt:new Date(Date.now()+VERIFY_TTL_H*3600_000)}});
      // CSPRNG suffix avoids the old in-transaction catch-and-retry on
      // arbitrary failures (a unique error aborts a PostgreSQL transaction).
      const organization=await tx.organization.create({data:{name:orgName,slug:`${slugBase(email)}-${randomBytes(8).toString("hex")}`}});
      const membership=await tx.membership.create({data:{userId:user.id,organizationId:organization.id,role:"owner"}});
      const claimSummary=await claim(membership.userId,membership.organizationId);

      // Bind the exact new owner session before COMMIT. A failed insert or
      // signature must roll back account creation and the legacy claim too.
      const session=await tx.session.create({data:{userId:membership.userId,organizationId:membership.organizationId,membershipId:membership.id,userAgent:req.headers.get("user-agent")?.slice(0,300)??null,expiresAt:new Date(Date.now()+SESSION_MAX_AGE_SEC*1000)}});
      const token=await createSessionToken(user.id,session.id);
      if(!token)throw Error("Registration session signing unavailable");
      return {user,organization,claimSummary,token};
    });
    committed=true;

    await sweepExpiredSessions(); // best effort; no lock or external mail in the transaction
    let delivery:"console"|"smtp"|"unavailable"="unavailable";
    try{
      delivery=(await sendMail({
        to:email,subject:"Confirm your Ibismuh Studio email",
        text:[`Welcome to Ibismuh Studio${name?", "+name:""}!`,"","Confirm your email address:",verifyUrl.toString(),"",`This link expires in ${VERIFY_TTL_H} hours. If you did not create this account, ignore this message.`].join("\n"),
      })).delivered;
    }catch{
      delivery="unavailable";
      // SMTP errors may contain a relay credential or recipient. Do not log
      // the message, stack, input, email, token, or message body.
      rlog.warn("Verification mail delivery unavailable after registration",{category:"verification-mail"});
    }
    const res=json({
      user:{id:created.user.id,email,name:name??null},
      organization:{id:created.organization.id,name:orgName},
      claim:created.claimSummary,
      verification:{required:true,
        // Console mode uses the relative link (preview origin law); SMTP
        // delivery failure is reported truthfully and the account still exists.
        url:linkInResponse()?`/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`:undefined,
        expiresHours:VERIFY_TTL_H,delivery},
    },201);
    res.cookies.set(sessionCookie(created.token));
    return res;
  }catch(err){
    if(committed){rlog.error("Registration account committed; response completion failed",safeFailure(err));return json({error:"Your account was created. Sign in to continue.",accountCreated:true,requestId},500);}
    if(err instanceof RegistrationRefusal){
      if(err.reason==="duplicate-email")return json({error:"This email is already registered — sign in instead",requestId},409);
      if(err.reason==="legacy-password-required"||err.reason==="legacy-password-wrong")return json({error:err.reason==="legacy-password-wrong"?"That is not the studio's current access password":"This studio is being upgraded from a locked single-user install — the first account must also prove the CURRENT access password",legacyClaimRequired:true,requestId},403);
      rlog.warn("Legacy registration requires operator review",{category:"legacy-review-required"});
      return json({error:"Registration is unavailable pending review of the legacy upgrade. Contact the studio administrator.",requestId},503);
    }
    if(duplicateEmail(err))return json({error:"This email is already registered — sign in instead",requestId},409);
    rlog.error("Registration failed",safeFailure(err));
    return json({error:"Registration failed. Please try again later.",requestId},500);
  }
}
