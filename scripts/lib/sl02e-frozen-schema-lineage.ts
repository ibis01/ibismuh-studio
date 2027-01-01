/** Exact frozen SL02D/SL02E historical lineage; no schema ignore or receipt reset.
 * Original schema Git blob pinned from accepted main cca8210d; only the exact
 * additive SL02J table/backrelation can be reversed to that frozen schema. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {SL02_DEP206_SHA256,reverseReviewedDependency206Lock} from "./sl02e-dependency-lineage-206";
const sha=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
const blob=(s:string)=>{const b=Buffer.from(s,"utf8");return createHash("sha1").update(Buffer.from("blob "+b.length+"\0")).update(b).digest("hex");};
type Change={original:string;reviewed:string};
function reverseExact(current:string,changes:readonly Change[]){
 let prior=current;
 for(const c of [...changes].reverse()){
  assert.ok(c.reviewed.length>0,"Empty lineage change");
  assert.equal(prior.split(c.reviewed).length,2,"Reviewed lineage segment must occur exactly once");
  prior=prior.replace(c.reviewed,c.original);
 }
 return prior;
}
const schemaChanges:readonly Change[]=[
  {
    "original": "",
    "reviewed": "  groqDirectorGrant GroqDirectorGrant?\n\n"
  },
  {
    "original": "",
    "reviewed": "\n// SL02J fixture-only irrevocable one-attempt evidence, not a production grant.\n// No live actor FK; consumed or revoked operations survive tenant deletion.\nmodel GroqDirectorGrant {\n  id                    String    @id\n  accountRef            String\n  tenantRef             String\n  actorRef              String\n  projectRef            String\n  credentialRevisionRef String\n  grantDigest           String\n  consentDigest         String\n  reviewDigest          String\n  wireDigest            String\n  quotaWindowsJson      String\n  tokenCeiling          Int\n  phase                 String\n  expiresAt             DateTime\n  createdAt             DateTime  @default(now())\n  revokedAt             DateTime?\n  consumedAt            DateTime?\n  billingEvidenceDigest String?\n  retainedId            String?   @unique\n  retention             ProviderSpendRetention? @relation(fields: [retainedId], references: [id], onDelete: Restrict)\n  @@unique([accountRef, wireDigest])\n}\n\n"
  }
];
// Exact separately reviewed J3 nullable credential revision and authority metadata.
const schemaJ3Changes:readonly Change[]=[
  {
    "original": "",
    "reviewed": "  revisionToken String? // fresh opaque UUID for each save; legacy NULL refuses native grant only\n"
  },
  {
    "original": "",
    "reviewed": "  authorityJson         String? // versioned server-signed native policy; null = fixture only\n  authoritySignature    String?\n"
  }
];
const schemaJ5Changes:readonly Change[]=[{original:"",reviewed:"  nativeJobId           String?   @unique\n  nativeJobPayloadDigest String?\n  nativeJobBindingSignature String?\n"}];
const schemaLntAChanges:readonly Change[]=[
  {
    "original": "",
    "reviewed": "  // Legacy immutable narration take pointer; NULL retains historical readers.\n  currentLegacyNarrationTakeId String?\n  currentLegacyNarrationTake LegacyNarrationTake? @relation(\"LegacyCurrentNarrationTake\", fields: [currentLegacyNarrationTakeId, id, organizationId], references: [id, videoId, organizationId], onDelete: NoAction, onUpdate: NoAction)\n  legacyNarrationTakes LegacyNarrationTake[] @relation(\"LegacyNarrationTakeOwner\")\n"
  },
  {
    "original": "",
    "reviewed": "  @@unique([currentLegacyNarrationTakeId, id, organizationId], map: \"Video_current_legacy_take_key\")\n"
  },
  {
    "original": "",
    "reviewed": "}\n\n// LNT-A: append-only metadata for a fully verified immutable narration take.\n// No legacy row is backfilled. No runtime writer is activated in Stage A.\nmodel LegacyNarrationTake {\n  id             String @id\n  videoId        String\n  organizationId String\n  parentTakeId   String?\n  jobId          String @unique\n  createdBy      String\n  sourceSha256   String\n  manifestSha256 String\n  manifestJson   String\n  createdAt      DateTime @default(now())\n  video          Video @relation(\"LegacyNarrationTakeOwner\", fields: [videoId, organizationId], references: [id, organizationId], onDelete: Cascade, onUpdate: NoAction)\n  parentTake     LegacyNarrationTake? @relation(\"LegacyNarrationTakeParent\", fields: [parentTakeId, videoId, organizationId], references: [id, videoId, organizationId], onDelete: NoAction, onUpdate: NoAction)\n  childTakes     LegacyNarrationTake[] @relation(\"LegacyNarrationTakeParent\")\n  currentFor     Video? @relation(\"LegacyCurrentNarrationTake\")\n  @@unique([id, videoId, organizationId], map:\"LegacyNarrationTake_identity_key\")\n  @@index([videoId, organizationId, createdAt], map:\"LegacyNarrationTake_history_idx\")\n"
  }
];
const projectionChanges:readonly Change[]=[
  {
    "original": "import type {EditorialReview}",
    "reviewed": "import {verifySL02JSchemaLineage,verifySL02EProjectionLineage} from \"./lib/sl02e-frozen-schema-lineage\";\nimport type {EditorialReview}"
  },
  {
    "original": "for(const source of baseline.sourceFiles)assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,\"SL02D frozen source changed: \"+source.path);",
    "reviewed": "const expectedSchema=baseline.sourceFiles.find(s=>s.path===\"prisma/schema.sqlite.prisma\");\nassert.ok(expectedSchema,\"Frozen receipt must bind the SQLite schema\");\nconst schemaLineage=verifySL02JSchemaLineage(readFileSync(join(root,expectedSchema.path),\"utf8\"),expectedSchema.sha256);\nconst projectionLineage=verifySL02EProjectionLineage(readFileSync(join(root,\"scripts/sl02e-tuning-projection.mts\"),\"utf8\"));\nfor(const source of baseline.sourceFiles)if(source.path!==expectedSchema.path)assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,\"SL02D frozen source changed: \"+source.path);"
  },
  {
    "original": " const {explicitDirectionSteps}=await import(\"../src/lib/ibismuh/authored-slide-direction\");",
    "reviewed": " // Prove the real fresh current DB and private generated client schema agree.\n execFileSync(join(root,\"node_modules/.bin/prisma\"),[\"migrate\",\"diff\",\"--from-schema\",\"prisma/schema.sqlite.prisma\",\"--to-schema\",\"node_modules/.prisma/client/schema.prisma\",\"--exit-code\"],{cwd:root,env:{...process.env},stdio:\"pipe\",timeout:120000});\n const {explicitDirectionSteps}=await import(\"../src/lib/ibismuh/authored-slide-direction\");"
  },
  {
    "original": "if(args.length===2)writeFileSync(resolve(root,args[1]),receiptText,{flag:\"wx\",mode:0o600});\nelse assert.equal(readFileSync(join(root,\"docs/quality/sl02e/tuning-advisor-receipt.json\"),\"utf8\"),receiptText,\"Committed SL02E receipt does not reproduce\");",
    "reviewed": "// Keep the original receipt immutable. Current projection reports its actual\n// source provenance; compare every historical byte only after exact reviewed\n// script/schema ancestry is independently restored and verified above.\nconst historicalReport={...report,sourceFiles:sourceFiles.map(s=>s.path===\"scripts/sl02e-tuning-projection.mts\"?{...s,sha256:projectionLineage.originalSha256}:s)};\nconst historicalReceipt={...historicalReport,receiptFingerprint:sha256Hex(canonicalStringify(historicalReport))};\nconst frozenReceiptBytes=readFileSync(join(root,\"docs/quality/sl02e/tuning-advisor-receipt.json\"));\nassert.equal(sha256HexBytes(frozenReceiptBytes),\"4916ac6eae042c5e3840efe5642101832071da39f4c85ba4b94fa496a70c23a5\",\"Frozen SL02E receipt bytes changed\");\nassert.equal(frozenReceiptBytes.toString(\"utf8\"),JSON.stringify(historicalReceipt,null,2)+\"\\n\",\"Committed SL02E projection does not reproduce under reviewed schema lineage\");\nconsole.log(JSON.stringify({kind:\"SL02J-SL02E-reviewed-schema-compatibility\",schemaLineage,projectionLineage,currentReceiptFingerprint:receipt.receiptFingerprint,historicalReceiptFingerprint:historicalReceipt.receiptFingerprint,generatedSchemaDrift:\"none\",frozenProjectionBytesReproduced:true,networkAttempts,heldOutGenerated:0,heldOutScored:0}));\nif(args.length===2)writeFileSync(resolve(root,args[1]),receiptText,{flag:\"wx\",mode:0o600});"
  },
  {
    "original": " const {db}=await import(\"../src/lib/db\");\n fixtureAppRows=",
    "reviewed": " const {db}=await import(\"../src/lib/db\");\n assert.equal(await db.groqDirectorGrant.count(),0,\"Fresh current grant table is present and empty\");\n assert.equal(await db.providerSpendRetention.count(),0,\"Fresh current retention table is present and empty\");\n fixtureAppRows="
  }
];
const personalDraftChanges:readonly Change[]=[
  {
    "original": "",
    "reviewed": "  personalCreationDrafts PersonalCreationDraft[]\n\n"
  },
  {
    "original": "",
    "reviewed": "\n// Private draft inputs, scoped to the acting membership. A null payload is an\n// explicit discard tombstone; a fresh revision prevents stale recreation.\nmodel PersonalCreationDraft {\n  organizationId String\n  userId          String\n  kind            String\n  revision        String\n  payloadJson     String?\n  createdAt       DateTime @default(now())\n  updatedAt       DateTime @updatedAt\n  membership      Membership @relation(fields: [userId, organizationId], references: [userId, organizationId], onDelete: Cascade)\n\n  @@id([organizationId, userId, kind])\n  @@index([userId])\n}\n\n"
  }
];
const lntB3aChanges:readonly Change[]=[
  {
    "original": "",
    "reviewed": "  legacyNarrationAdmissions LegacyNarrationAdmission[] @relation(\"LegacyNarrationAdmissionOwner\")\n"
  },
  {
    "original": "",
    "reviewed": "\n// LNT-B3a: inactive durable namespace/gross-hold metadata foundation.\n// No runtime admission, storage writer, expiry sweeper or release exists yet.\nmodel LegacyNarrationAdmission {\n  admissionId       String @id\n  namespaceId       String @unique\n  namespaceClaimId  String @unique\n  holdId            String @unique\n  jobId             String @unique\n  organizationId    String\n  videoId           String\n  takeId            String\n  actorId           String\n  manifestSha256    String\n  admissionBinding  String\n  recordJson        String\n  recordFingerprint String\n  reservedBytes     BigInt\n  createdAt         DateTime @default(now())\n  video             Video @relation(\"LegacyNarrationAdmissionOwner\", fields: [videoId, organizationId], references: [id, organizationId], onDelete: Restrict, onUpdate: NoAction)\n\n  @@unique([organizationId, videoId, takeId], map: \"LegacyNarrationAdmission_scope_key\")\n  @@index([organizationId])\n}\n"
  }
];
// Exact reviewed auth binding additions; frozen historical receipts unchanged.
const authMembershipChanges:readonly Change[]=[
  {
    "original": "",
    "reviewed": "  apiTokens ApiToken[]\n"
  },
  {
    "original": "",
    "reviewed": "  membershipId   String? // new sessions bind the exact membership; legacy NULL uses the issuance timestamp\n"
  },
  {
    "original": "",
    "reviewed": "  organizationId String? // legacy NULL cannot prove its originating workspace; reissue required\n"
  },
  {
    "original": "",
    "reviewed": "  membership Membership? @relation(fields: [userId, organizationId], references: [userId, organizationId], onDelete: Cascade, onUpdate: NoAction)\n\n  @@index([userId, organizationId])\n"
  }
];
export function restoreAuthMembershipPredecessor(current:string,pg:boolean):string{
 const reviewedSha=pg?"2decd6afd31387380b67e11c9bdc2f7a8626e6c1500378bfdfd986ac1c62b26a":"d7a2085b1d909a269f0b7b53d7a2d137e2df8f8e5e2d5527bf03d6b50e0f0b0a";
 const reviewedBlob=pg?"dbc20528980878a5bff352a961afeece4eba9f9a":"7cc9a5e720f04d6bb3c81df40ec1f043fb9167db";
 if(sha(current)!==reviewedSha)return current;
 assert.equal(blob(current),reviewedBlob,"Reviewed auth membership schema blob changed");
 const prior=reverseExact(current,authMembershipChanges);
 assert.equal(sha(prior),pg?"cfe53c019c16caace6ab2b7d9850d3e8240e7401db9f77b131f34cdc7dc2303a":"7aadbcd8cd8fa2e3bf05c6248d752cfe0d5ce1b9f8ae735f975d7d8477ecbe8a","Auth binding must reverse exactly to LNT-B3a");
 assert.equal(blob(prior),pg?"17e7a01b2425e7a7adf8a0a7ce4d5756a72f6046":"7a7c64896b4e9718bccb2d5676625ae6aabd8246");
 return prior;
}
// B3a adds only an inactive admission table and its backrelation. Both exact
// current hashes are pinned before reversing; older accepted schemas remain
// valid and no other schema change may pass as this milestone.
export function restoreLntB3aPredecessor(current:string,pg:boolean):string{
 current=restoreAuthMembershipPredecessor(current,pg);
 const reviewedSha=pg?"cfe53c019c16caace6ab2b7d9850d3e8240e7401db9f77b131f34cdc7dc2303a":"7aadbcd8cd8fa2e3bf05c6248d752cfe0d5ce1b9f8ae735f975d7d8477ecbe8a";
 const reviewedBlob=pg?"17e7a01b2425e7a7adf8a0a7ce4d5756a72f6046":"7a7c64896b4e9718bccb2d5676625ae6aabd8246";
 const predecessorSha=pg?"64ddd022d640455fa207119e389f938ea8bb4fc3685ecef7fca57fd2f2eea67b":"e2a4fd41045c9a68b4cd08c158384e15551cf157b1582070f2dcee6333fb9e35";
 const predecessorBlob=pg?"4694a63e999d05268b1572e342b4656c718ad309":"a463918024af8497230cad6971abe07ebcd2e123";
 if(sha(current)!==reviewedSha)return current; // legacy or unreviewed; outer exact guard decides
 assert.equal(blob(current),reviewedBlob,"Reviewed LNT-B3a schema blob changed");
 const prior=reverseExact(current,lntB3aChanges);
 assert.equal(sha(prior),predecessorSha,"LNT-B3a must reverse exactly to private draft schema");
 assert.equal(blob(prior),predecessorBlob,"Restored private draft schema blob changed");
 return prior;
}

// Reconstruct the *exact* schema at the LNT-A milestone for its populated
// predecessor harness. The private-draft migration is newer than that
// milestone: remove only its reviewed additions before reversing LNT-A.
// Both historical and current hashes are explicit; future schema changes
// must be reviewed rather than silently stripped.
export function restoreLntASchema(current:string,pg:boolean):string{
 current=restoreLntB3aPredecessor(current,pg);
 const eraSha=pg?"dd97e66205798b03e5f78f28c28ad41c83b012fdc27a8aa8ac723e72a3f3772c":"295483f2d3d6f2228b3fed47a7859b3722be05e1215ec19b6688525292300d3d";
 const eraBlob=pg?"8a7ba7d09bc2d6207d632a192c8963bb8148e872":"bab6326966f0cd9ad7202c926e0fd5d4eab94ab1";
 const draftSha=pg?"64ddd022d640455fa207119e389f938ea8bb4fc3685ecef7fca57fd2f2eea67b":"e2a4fd41045c9a68b4cd08c158384e15551cf157b1582070f2dcee6333fb9e35";
 const draftBlob=pg?"4694a63e999d05268b1572e342b4656c718ad309":"a463918024af8497230cad6971abe07ebcd2e123";
 const currentSha=sha(current);
 if(currentSha===eraSha){assert.equal(blob(current),eraBlob,"Reviewed LNT-A era blob changed");return current;}
 assert.equal(currentSha,draftSha,"Unreviewed schema after LNT-A");
 assert.equal(blob(current),draftBlob,"Reviewed private draft schema blob changed");
 const era=reverseExact(current,personalDraftChanges);
 assert.equal(sha(era),eraSha,"Private draft schema must reverse exactly to LNT-A");
 assert.equal(blob(era),eraBlob,"Restored LNT-A era blob changed");
 return era;
}
export function verifySL02JSchemaLineage(current:string,expected:string){
 const originalSha256="e2ae02e2ea29f6a531c30ee43aa0f993894ffb7f33d178242298ce0e711caeeb",originalGitBlob="c62d5f57ecaf9ca36f5e5aeca8883d07b9b24007",currentSha256=sha(current),currentGitBlob=blob(current);
 assert.equal(expected,originalSha256,"Unexpected frozen schema lineage");
 const sl02jSha256="cb02af9638308e9d10a8951b85b954a5f3bb7e0ee31b18a7d9ffb3e69cb482d9",sl02jGitBlob="7220238720595e40ca6ce5dd4ea87b8443b31b2f",sl02j3Sha256="c20c8fbfd961d14e3db506f5f089effdf071b6661ab37ab3fdddc1dddb41dd56",sl02j3GitBlob="d024fee29645338cd0aa781116b4db1c036e9d20";
 let sl02j=current,kind:"SL02J-additive-only"|"SL02J3-additive-only"|"SL02J5-additive-only"|"LNT-A-additive-only"|"PERSONAL-DRAFT-additive-only"|"LNT-B3A-additive-only"="SL02J-additive-only";
 sl02j=restoreLntB3aPredecessor(current,false);
 if(sl02j!==current)kind="LNT-B3A-additive-only";
 const j5Sha="054487c9771ee0b51e72af684761a1c25f9ae8c446a16ac950824c0c45cbf268",j5Blob="6b814bc96c14bacbb4b320224663cbc1e0a58a7d";
 const lntSha="295483f2d3d6f2228b3fed47a7859b3722be05e1215ec19b6688525292300d3d",lntBlob="bab6326966f0cd9ad7202c926e0fd5d4eab94ab1";
 if(sha(sl02j)==="e2a4fd41045c9a68b4cd08c158384e15551cf157b1582070f2dcee6333fb9e35"){
  assert.equal(blob(sl02j),"a463918024af8497230cad6971abe07ebcd2e123","Reviewed private draft SQLite schema blob changed");
  sl02j=reverseExact(sl02j,personalDraftChanges);if(kind!=="LNT-B3A-additive-only")kind="PERSONAL-DRAFT-additive-only";
  assert.equal(sha(sl02j),lntSha,"Private draft schema must reverse exactly to LNT-A");
 }
 if(sha(sl02j)===lntSha){
  assert.equal(blob(sl02j),lntBlob,"Reviewed LNT-A SQLite schema blob changed");
  sl02j=reverseExact(sl02j,schemaLntAChanges);if(kind!=="PERSONAL-DRAFT-additive-only"&&kind!=="LNT-B3A-additive-only")kind="LNT-A-additive-only";
  assert.equal(sha(sl02j),j5Sha,"LNT-A must reverse exactly to J5");
 }
 if(sha(sl02j)===j5Sha){
  assert.equal(blob(sl02j),j5Blob,"Reviewed J5 SQLite schema blob changed");
  sl02j=reverseExact(sl02j,schemaJ5Changes);if(kind!=="LNT-A-additive-only"&&kind!=="PERSONAL-DRAFT-additive-only"&&kind!=="LNT-B3A-additive-only")kind="SL02J5-additive-only";
  assert.equal(sha(sl02j),sl02j3Sha256,"J5 must reverse exactly to J3");
 }
 if(sha(sl02j)===sl02j3Sha256){
  assert.equal(blob(sl02j),sl02j3GitBlob,"Reviewed J3 SQLite schema blob changed");
  assert.ok(schemaJ3Changes.every(c=>c.original===""&&c.reviewed.length>0),"Non-additive J3 schema lineage");
  sl02j=reverseExact(sl02j,schemaJ3Changes);
  if(kind!=="SL02J5-additive-only"&&kind!=="LNT-A-additive-only"&&kind!=="PERSONAL-DRAFT-additive-only"&&kind!=="LNT-B3A-additive-only")kind="SL02J3-additive-only";
 }
 assert.equal(sha(sl02j),sl02jSha256,"Unreviewed current SQLite schema change");
 assert.equal(blob(sl02j),sl02jGitBlob,"Reviewed SQLite schema blob changed");
 assert.ok(schemaChanges.every(c=>c.original===""&&c.reviewed.length>0),"Non-additive schema lineage");
 const original=reverseExact(sl02j,schemaChanges);
 assert.equal(sha(original),originalSha256,"Reverse additive schema does not reproduce frozen SHA");
 assert.equal(blob(original),originalGitBlob,"Reverse additive schema does not reproduce pinned Git blob");
 return {originalSha256,originalGitBlob,currentSha256,currentGitBlob,kind:restoreAuthMembershipPredecessor(current,false)!==current?"AUTH-MEMBERSHIP-additive-only":kind,intermediateSha256:sl02jSha256,intermediateGitBlob:sl02jGitBlob};
}
// J5 adds only the exact official SDK lock entries; reversal must reproduce
// both the frozen file SHA and Git object, not merely ignore dependencies.
const lockJ5Changes:readonly Change[]=[
  {
    "original": "",
    "reviewed": "        \"groq-sdk\": \"1.6.0\",\n"
  },
  {
    "original": "",
    "reviewed": "    \"node_modules/groq-sdk\": {\n      \"version\": \"1.6.0\",\n      \"resolved\": \"https://registry.npmjs.org/groq-sdk/-/groq-sdk-1.6.0.tgz\",\n      \"integrity\": \"sha512-ggMgo6n84aZdNObgkSbSxWrdAq4wABsViIRb5e4N15bMUtDLZVhqlgZOI7X4TeqdBMdaVUOuUdZxAZIp06u0vw==\",\n      \"license\": \"Apache-2.0\",\n      \"bin\": {\n        \"groq-sdk\": \"bin/cli\"\n      }\n    },\n"
  }
];
export function verifySL02J5LockLineage(current:string,expected:string){
 const originalSha256="5660c73b7dc76db464fb0123834d9baacee3f35fdf25e1c2c6eef58af9b14620",originalGitBlob="b161d015db00157cc5cfebf120063fd16e21e76e",currentSha256=sha(current),currentGitBlob=blob(current);
 assert.equal(expected,originalSha256,"Unexpected frozen lock lineage");
 if(currentSha256===originalSha256){assert.equal(currentGitBlob,originalGitBlob);return {originalSha256,originalGitBlob,currentSha256,currentGitBlob,kind:"original"};}
 const dep206=currentSha256===SL02_DEP206_SHA256;
 const j5=dep206?reverseReviewedDependency206Lock(current):current;
 assert.equal(sha(j5),"7a1226eec7453ae606f7c42a1a064f6644cf7cff1559e4e7af48313512665f18","Unreviewed current dependency lock change");
 assert.equal(blob(j5),"13dd918b019734410d20385eaa1a021da4263117","Reviewed J5 lock Git blob changed");
 const restored=reverseExact(j5,lockJ5Changes);
 assert.equal(sha(restored),originalSha256,"J5 lock does not reverse to frozen SHA");
 assert.equal(blob(restored),originalGitBlob,"J5 lock does not reverse to frozen Git blob");
 return {originalSha256,originalGitBlob,currentSha256,currentGitBlob,kind:dep206?"SL02J5-dependabot-206-reversible":"SL02J5-official-sdk-only"};
}
const projectionJ5Changes:readonly Change[]=[
  {
    "original": "import {verifySL02JSchemaLineage,verifySL02EProjectionLineage}",
    "reviewed": "import {verifySL02JSchemaLineage,verifySL02EProjectionLineage,verifySL02J5LockLineage}"
  },
  {
    "original": "for(const source of baseline.sourceFiles)if(source.path!==expectedSchema.path)assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,\"SL02D frozen source changed: \"+source.path);",
    "reviewed": "const expectedLock=baseline.sourceFiles.find(s=>s.path===\"package-lock.json\");\nassert.ok(expectedLock,\"Frozen receipt must bind dependency lock\");\nconst lockLineage=verifySL02J5LockLineage(readFileSync(join(root,expectedLock.path),\"utf8\"),expectedLock.sha256);\nfor(const source of baseline.sourceFiles)if(source.path!==expectedSchema.path&&source.path!==expectedLock.path)assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,\"SL02D frozen source changed: \"+source.path);"
  },
  {
    "original": "schemaLineage,projectionLineage,currentReceiptFingerprint:",
    "reviewed": "schemaLineage,projectionLineage,lockLineage,currentReceiptFingerprint:"
  }
];
const projectionV8Changes:readonly Change[]=[
  {
    "original": "import {verifySL02JSchemaLineage,verifySL02EProjectionLineage,verifySL02J5LockLineage}",
    "reviewed": "import {verifySL02JSchemaLineage,verifySL02EProjectionLineage,verifySL02J5LockLineage,verifySL02DV8SourceLineage}"
  },
  {
    "original": "for(const source of baseline.sourceFiles)if(source.path!==expectedSchema.path&&source.path!==expectedLock.path)assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,\"SL02D frozen source changed: \"+source.path);",
    "reviewed": "const v8SourceLineage=[];\nfor(const source of baseline.sourceFiles)if(source.path!==expectedSchema.path&&source.path!==expectedLock.path){\n if(source.path===\"src/lib/ibismuh/authored-slides-source.ts\"||source.path===\"src/lib/ibismuh/authored-slide-assets.ts\"){\n  v8SourceLineage.push({path:source.path,...verifySL02DV8SourceLineage(source.path,readFileSync(join(root,source.path),\"utf8\"),source.sha256)});\n }else assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,\"SL02D frozen source changed: \"+source.path);\n}\nassert.equal(v8SourceLineage.length,2,\"Both frozen V8 source paths must be checked\");"
  },
  {
    "original": "schemaLineage,projectionLineage,lockLineage,currentReceiptFingerprint:",
    "reviewed": "schemaLineage,projectionLineage,lockLineage,v8SourceLineage,currentReceiptFingerprint:"
  }
];
const projectionAuthChanges:readonly Change[]=[
  {
    "original": "verifySL02DV8SourceLineage}",
    "reviewed": "verifySL02DV8SourceLineage,verifySL02DAuthFixtureLineage}"
  },
  {
    "original": " }else assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,",
    "reviewed": " }else if(source.path===\"scripts/sl02d-tuning-baseline.mts\"){\n  verifySL02DAuthFixtureLineage(readFileSync(join(root,source.path),\"utf8\"),source.sha256);\n }else assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,"
  }
];
const projectionHeadlineChanges:readonly Change[]=[
  {
    "original": "import {fileURLToPath} from \"node:url\";\nimport {canonicalStringify,sha256Hex,sha256HexBytes} from \"../src/lib/ibismuh/canonical\";\nimport {decideDirectionTreatment,directionMetadataTerms,type VisualMetadataEvidence,type VisualTreatmentDecision} from \"./lib/sl02e-visual-treatment\";\nimport {verifySL02JSchemaLineage,verifySL02EProjectionLineage,verifySL02J5LockLineage,verifySL02DV8SourceLineage,verifySL02DAuthFixtureLineage} from \"./lib/sl02e-frozen-schema-lineage\";\nimport type {EditorialReview} from \"../src/lib/ibismuh/authored-slide-editorial-review\";\nimport type {AuthoredSlideDirectionInput} from \"../src/lib/ibismuh/authored-slide-direction-contract\";\n\n",
    "reviewed": "import {fileURLToPath} from \"node:url\";\nimport {canonicalStringify,sha256Hex,sha256HexBytes} from \"../src/lib/ibismuh/canonical\";\nimport {decideDirectionTreatment,directionMetadataTerms,type VisualMetadataEvidence,type VisualTreatmentDecision} from \"./lib/sl02e-visual-treatment\";\nimport {verifySL02JSchemaLineage,verifySL02EProjectionLineage,verifySL02J5LockLineage,verifySL02DV8SourceLineage,verifySL02DAuthFixtureLineage,verifySL02DHeadlineDirectionLineage} from \"./lib/sl02e-frozen-schema-lineage\";\nimport type {EditorialReview} from \"../src/lib/ibismuh/authored-slide-editorial-review\";\nimport type {AuthoredSlideDirectionInput} from \"../src/lib/ibismuh/authored-slide-direction-contract\";\n\n"
  },
  {
    "original": "  v8SourceLineage.push({path:source.path,...verifySL02DV8SourceLineage(source.path,readFileSync(join(root,source.path),\"utf8\"),source.sha256)});\n }else if(source.path===\"scripts/sl02d-tuning-baseline.mts\"){\n  verifySL02DAuthFixtureLineage(readFileSync(join(root,source.path),\"utf8\"),source.sha256);\n }else assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,\"SL02D frozen source changed: \"+source.path);\n}\nassert.equal(v8SourceLineage.length,2,\"Both frozen V8 source paths must be checked\");\n",
    "reviewed": "  v8SourceLineage.push({path:source.path,...verifySL02DV8SourceLineage(source.path,readFileSync(join(root,source.path),\"utf8\"),source.sha256)});\n }else if(source.path===\"scripts/sl02d-tuning-baseline.mts\"){\n  verifySL02DAuthFixtureLineage(readFileSync(join(root,source.path),\"utf8\"),source.sha256);\n }else if(source.path===\"src/lib/ibismuh/authored-slide-direction.ts\"){\n  verifySL02DHeadlineDirectionLineage(readFileSync(join(root,source.path),\"utf8\"),readFileSync(join(root,\"src/lib/ibismuh/authored-slide-direction-headline.ts\"),\"utf8\"),source.sha256);\n }else assert.equal(sha256HexBytes(readFileSync(join(root,source.path))),source.sha256,\"SL02D frozen source changed: \"+source.path);\n}\nassert.equal(v8SourceLineage.length,2,\"Both frozen V8 source paths must be checked\");\n"
  }
];
export function verifySL02EProjectionLineage(current:string){
 let reviewed=current;
 if(sha(current)==="54d45e51a1902d36b98b48f74f1e39e1849b3a76bd6540a7f9d95d0ab720d4ea"){
  assert.equal(blob(current),"6507edf3ce54396edc0c2ff40f5c98d6ed8fe3e7","Reviewed headline projection Git blob changed");
  reviewed=reverseExact(current,projectionHeadlineChanges);
  assert.equal(sha(reviewed),"53cee84a0f855a7fc8248ce5edeb01d44f08e4b855af68a56fdc3908ca4f295d","Headline projection must reverse exactly to auth fixture");
  assert.equal(blob(reviewed),"385894deba6f8de6b5d85ff6993043a5c3bdd6f8");
 }
 if(sha(reviewed)==="53cee84a0f855a7fc8248ce5edeb01d44f08e4b855af68a56fdc3908ca4f295d"){
  assert.equal(blob(reviewed),"385894deba6f8de6b5d85ff6993043a5c3bdd6f8","Reviewed auth fixture projection Git blob changed");
  reviewed=reverseExact(reviewed,projectionAuthChanges);
  assert.equal(sha(reviewed),"da3cab343efe424c3d5e03378218338dbae0ed43d39d27e105d719bea2a2de6e","Auth fixture projection must reverse exactly to V8");
  assert.equal(blob(reviewed),"f07aca9394d9b7266cadf1d23675eff544368cf1");
 }
 if(sha(reviewed)==="da3cab343efe424c3d5e03378218338dbae0ed43d39d27e105d719bea2a2de6e"){
  assert.equal(blob(reviewed),"f07aca9394d9b7266cadf1d23675eff544368cf1","Reviewed V8 projection Git blob changed");
  reviewed=reverseExact(reviewed,projectionV8Changes);
  assert.equal(sha(reviewed),"5770cf64ed7dc78e6c0d16af6991801aad2e79343756e09c3f6eb30dc5264f17","V8 projection must reverse exactly to J5");
  assert.equal(blob(reviewed),"ff75b7939b5165b8409c0b25d61d8b921500ca0a","V8 projection prior Git blob changed");
 }
 if(sha(reviewed)==="5770cf64ed7dc78e6c0d16af6991801aad2e79343756e09c3f6eb30dc5264f17"){
  assert.equal(blob(reviewed),"ff75b7939b5165b8409c0b25d61d8b921500ca0a","Reviewed J5 projection Git blob changed");
  reviewed=reverseExact(reviewed,projectionJ5Changes);
  assert.equal(sha(reviewed),"e428e5c071e81addeca8fe91039639d5134e3e383b56ff8a528389fd73666d2c","J5 projection must reverse exactly to prior");
  assert.equal(blob(reviewed),"d861ce2e4c6935aa457dbc4cfa410512a2f5965e","J5 projection prior Git blob changed");
 }

 assert.equal(sha(reviewed),"e428e5c071e81addeca8fe91039639d5134e3e383b56ff8a528389fd73666d2c","Projection changed beyond reviewed lineage guard");
 const original=reverseExact(reviewed,projectionChanges),originalSha256=sha(original),originalGitBlob=blob(original);
 assert.equal(originalSha256,"e17c97f153fbf9d352a9d0d27cab685088b9feb09a17f34e0847a3c5d31cd692","Projection changed beyond reviewed lineage guard");
 assert.equal(originalGitBlob,"9bd619f05e50858332d3a454ef0ceac0ed607d0b","Historical projection Git blob changed");
 return {originalSha256,originalGitBlob,currentSha256:sha(current),currentGitBlob:blob(current)};
}

// V8 adds the explicit silent-landscape diagram-focus contract. The frozen
// tuning baseline uses no presentation selection. Reverse only the reviewed
// source changes byte-for-byte; the actual tuning projection below still runs
// current runtime code, not the reconstructed historical modules.
const v8SourceLineage={
  "src/lib/ibismuh/authored-slides-source.ts": {
    "originalSha256": "64deac472d075163d25c6f38e019de6d432640d08a8759ed28d1d5d515932d39",
    "originalGitBlob": "fb3f5eaba4109e088a3e69617a227600de1f6793",
    "currentSha256": "230fe99c566a74ce4d0277cd66d5e852688093891d032e302a3c460678b34919",
    "currentGitBlob": "55db5382bfe1862dfbbb3788881272f963f241eb",
    "changes": [
      {
        "original": "",
        "reviewed": "import { diagramFocusEligible } from \"./authored-slides-contract\";\n"
      },
      {
        "original": "",
        "reviewed": " const focusScenes=new Set<string>();\n"
      },
      {
        "original": "   const r=obj(entry);exact(r,[\"durationMs\",\"layout\",\"headline\",\"steps\",\"bars\",\"source\",\"image\",...(narrated?[\"narration\"]:[])]);\n",
        "reviewed": "   const r=obj(entry);exact(r,[\"durationMs\",\"layout\",\"headline\",\"steps\",\"bars\",\"source\",\"image\",\"presentation\",...(narrated?[\"narration\"]:[])]);\n"
      },
      {
        "original": "",
        "reviewed": "   if(r.presentation!==undefined){\n     if(r.presentation!==\"diagram-focus-v1\"||!image||!diagramFocusEligible({aspect:input.aspect===\"16:9\"?\"16:9\":\"9:16\",narrated,layout:String(layout),headline,fit:image.fit,image}))return refuse(\"Diagram focus requires a silent landscape photo, contain fit, near-landscape verified image and concise title; turn it off explicitly to change format\");\n     focusScenes.add(sceneRef);\n   }\n"
      },
      {
        "original": "",
        "reviewed": " if(focusScenes.size){\n   const body={version:8 as const,aspect:\"16:9\" as const,rows:rows.map(r=>({...r,...(focusScenes.has(r.sceneRef)?{presentation:\"diagram-focus-v1\" as const}:{})}))};\n   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};\n }\n"
      },
      {
        "original": " if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6)||deck.version===2&&deck.aspect!==\"16:9\"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!==\"16:9\"&&deck.aspect!==\"9:16\"||!Array.isArray(deck.rows)||typeof deck.fingerprint!==\"string\"||!hex.test(deck.fingerprint))return refuse(\"Corrupt authored deck\",409);\n",
        "reviewed": " if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8)||(deck.version===2||deck.version===8)&&deck.aspect!==\"16:9\"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!==\"16:9\"&&deck.aspect!==\"9:16\"||!Array.isArray(deck.rows)||typeof deck.fingerprint!==\"string\"||!hex.test(deck.fingerprint))return refuse(\"Corrupt authored deck\",409);\n"
      },
      {
        "original": "     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6)return refuse(\"Legacy deck cannot carry an image\",409);\n",
        "reviewed": "     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8)return refuse(\"Legacy deck cannot carry an image\",409);\n"
      },
      {
        "original": "",
        "reviewed": "   if(r.presentation!==undefined&&deck.version!==8)return refuse(\"Historical deck cannot carry diagram focus\",409);\n"
      },
      {
        "original": "",
        "reviewed": "    ...(r.presentation!==undefined?{presentation:r.presentation}:{}),\n"
      }
    ]
  },
  "src/lib/ibismuh/authored-slide-assets.ts": {
    "originalSha256": "032db20eee418a5fd4356a0fc412db8e6e8ba4042f9d0413b96a0af8f29ae0d4",
    "originalGitBlob": "1333c5926b68d56eb837678feef3ab6254137287",
    "currentSha256": "657f18bd2aeaef7ac85f7f675c0300be30a2a3ac8961646c5f06ac0d5b14e83a",
    "currentGitBlob": "224fb89bc05793f030e0ddfa389f522aeb88704c",
    "changes": [
      {
        "original": " if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6)return result;\n",
        "reviewed": " if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8)return result;\n"
      }
    ]
  }
} as const;
// V9 role admission changes only the two previously pinned source files.
// Reverse exact reviewed V9 changes to the V8 bytes, then run the unchanged V8
// and original source hash checks. No source path is exempt from validation.
const v9SourceLineage={
  "src/lib/ibismuh/authored-slides-source.ts": {
    "predecessorSha256": "230fe99c566a74ce4d0277cd66d5e852688093891d032e302a3c460678b34919",
    "predecessorGitBlob": "55db5382bfe1862dfbbb3788881272f963f241eb",
    "currentSha256": "2e37f98bacb065058810995da547b92b2d5ccaa987eb7909409ff60af43e37bb",
    "currentGitBlob": "0a49deaec86241fb50dc18d3f85360551d793eb1",
    "changes": [
      {
        "original": "import { diagramFocusEligible } from \"./authored-slides-contract\";\nimport type { AuthoredSlideInput,AuthoredSlidesDeck,AuthoredSlideImageRequest,AuthoredSlideImageBinding,AuthoredSlideImageRow,AuthoredSlideMusicControls,AuthoredSlideMusicTrackBinding } from \"./authored-slides-contract\";\n",
        "reviewed": "import { diagramFocusEligible,isAuthoredPhotoEditorialRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck } from \"./authored-slides-contract\";\nimport type { AuthoredSlideInput,AuthoredSlidesDeck,AuthoredSlideImageRequest,AuthoredSlideImageBinding,AuthoredSlideImageRow,AuthoredSlideMusicControls,AuthoredSlideMusicTrackBinding,AuthoredPhotoEditorialRole } from \"./authored-slides-contract\";\n"
      },
      {
        "original": "",
        "reviewed": " const editorialScenes=new Map<string,AuthoredPhotoEditorialRole>();\n"
      },
      {
        "original": "     if(r.presentation!==\"diagram-focus-v1\"||!image||!diagramFocusEligible({aspect:input.aspect===\"16:9\"?\"16:9\":\"9:16\",narrated,layout:String(layout),headline,fit:image.fit,image}))return refuse(\"Diagram focus requires a silent landscape photo, contain fit, near-landscape verified image and concise title; turn it off explicitly to change format\");\n     focusScenes.add(sceneRef);\n",
        "reviewed": "     if(r.presentation===\"diagram-focus-v1\"){\n       if(!image||!diagramFocusEligible({aspect:input.aspect===\"16:9\"?\"16:9\":\"9:16\",narrated,layout:String(layout),headline,fit:image.fit,image}))return refuse(\"Diagram focus requires a silent landscape photo, contain fit, near-landscape verified image and concise title; turn it off explicitly to change format\");\n       focusScenes.add(sceneRef);\n     }else{\n       if(!isAuthoredPhotoEditorialRole(r.presentation)||!image||!photoEditorialEligible(r.presentation,{aspect:input.aspect===\"16:9\"?\"16:9\":\"9:16\",narrated,captions:input.captions===true,music:!!controls,layout:String(layout),headline,fit:image.fit,image}))return refuse(\"Photo editorial presentation requires an eligible contained photo, concise title, landscape output, and silent or captioned local narration without music\");\n       editorialScenes.set(sceneRef,r.presentation);\n     }\n"
      },
      {
        "original": "",
        "reviewed": " if(editorialScenes.size){\n   if(focusScenes.size)return refuse(\"Diagram focus and editorial photo roles cannot share a deck; explicitly reset one recipe\");\n   const editorialRows=rows.map(r=>({...r,...(editorialScenes.has(r.sceneRef)?{presentation:editorialScenes.get(r.sceneRef)}:{})}));\n   if(narrated){\n     const body={version:9 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,rows:editorialRows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n     return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};\n   }\n   const body={version:9 as const,audioMode:\"silent\" as const,aspect:\"16:9\" as const,rows:editorialRows};\n   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};\n }\n"
      },
      {
        "original": " if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8)||(deck.version===2||deck.version===8)&&deck.aspect!==\"16:9\"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!==\"16:9\"&&deck.aspect!==\"9:16\"||!Array.isArray(deck.rows)||typeof deck.fingerprint!==\"string\"||!hex.test(deck.fingerprint))return refuse(\"Corrupt authored deck\",409);\n",
        "reviewed": " if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9)||(deck.version===2||deck.version===8||deck.version===9)&&deck.aspect!==\"16:9\"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!==\"16:9\"&&deck.aspect!==\"9:16\"||!Array.isArray(deck.rows)||typeof deck.fingerprint!==\"string\"||!hex.test(deck.fingerprint))return refuse(\"Corrupt authored deck\",409);\n"
      },
      {
        "original": " if(Object.keys(deck).some(k=>!(deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n",
        "reviewed": " if(deck.version===9&&deck.audioMode!==\"silent\"&&deck.audioMode!==\"narrated-captioned\")return refuse(\"Invalid editorial audio mode\",409);\n if(Object.keys(deck).some(k=>!(deck.version===9?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n"
      },
      {
        "original": "     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8)return refuse(\"Legacy deck cannot carry an image\",409);\n",
        "reviewed": "     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9)return refuse(\"Legacy deck cannot carry an image\",409);\n"
      },
      {
        "original": "   if(r.presentation!==undefined&&deck.version!==8)return refuse(\"Historical deck cannot carry diagram focus\",409);\n",
        "reviewed": "   if(r.presentation!==undefined&&(deck.version===8?r.presentation!==\"diagram-focus-v1\":deck.version===9?!isAuthoredPhotoEditorialRole(r.presentation):true))return refuse(\"Historical or mismatched deck cannot carry a photo presentation\",409);\n"
      },
      {
        "original": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(deck.version===4||deck.version===5||deck.version===6?{voice:deck.voice}:{}) ,...(deck.version===5||deck.version===6&&deck.captionMode===\"burned\"?{captions:true}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n",
        "reviewed": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n"
      }
    ]
  },
  "src/lib/ibismuh/authored-slide-assets.ts": {
    "predecessorSha256": "657f18bd2aeaef7ac85f7f675c0300be30a2a3ac8961646c5f06ac0d5b14e83a",
    "predecessorGitBlob": "224fb89bc05793f030e0ddfa389f522aeb88704c",
    "currentSha256": "17d1ab82edd2bf8293643d1458538ab9d24a11ac063ab169afcb52e9768b47fe",
    "currentGitBlob": "2f7230651c298f582ee3a6782b4df51d0473da1f",
    "changes": [
      {
        "original": " if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8)return result;\n",
        "reviewed": " if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9)return result;\n"
      }
    ]
  }
} as const;
// Exact explicitly selected V9 caption profile delta. Reverse to the reviewed
// V9 source before the existing frozen historical ancestry is checked.
const v9BalancedCaptionSourceLineage={
  "predecessorSha256": "2e37f98bacb065058810995da547b92b2d5ccaa987eb7909409ff60af43e37bb",
  "predecessorGitBlob": "0a49deaec86241fb50dc18d3f85360551d793eb1",
  "currentSha256": "4e4c4d9cf5beb4d42970c2f8b7abb384e3a5e2e7920f1f9a6c3e25c594a41a7b",
  "currentGitBlob": "fe25995b946da74418bd0d2b7ce91e80e418a858",
  "changes": [
    {
      "original": " const input=obj(raw);exact(input,[\"topic\",\"rows\",\"aspect\",\"voice\",\"captions\",\"music\"]);\n",
      "reviewed": " const input=obj(raw);exact(input,[\"topic\",\"rows\",\"aspect\",\"voice\",\"captions\",\"music\",\"captionProfile\"]);\n const captionProfile=input.captionProfile??null;if(captionProfile!==null&&captionProfile!==\"balanced-readable-v1\")return refuse(\"Unknown measured caption pacing profile\");\n"
    },
    {
      "original": "",
      "reviewed": " if(captionProfile&&(!editorialScenes.size||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls))return refuse(\"Balanced captions require captioned landscape photo editorial Slides without music; turn off the profile to change format\");\n"
    },
    {
      "original": "     const body={version:9 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,rows:editorialRows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n",
      "reviewed": "     const body={version:9 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),rows:editorialRows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n"
    },
    {
      "original": " if(Object.keys(deck).some(k=>!(deck.version===9?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n",
      "reviewed": " if(Object.keys(deck).some(k=>!(deck.version===9?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n"
    },
    {
      "original": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n",
      "reviewed": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...(deck.version===9&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n"
    }
  ]
} as const;
// V10: exact guided-process changes only; reverse to the accepted V9 bytes.
const v10GuidedSourceLineage={
  "src/lib/ibismuh/authored-slides-source.ts": {
    "predecessorSha256": "4e4c4d9cf5beb4d42970c2f8b7abb384e3a5e2e7920f1f9a6c3e25c594a41a7b",
    "predecessorGitBlob": "fe25995b946da74418bd0d2b7ce91e80e418a858",
    "predecessorKind": "V9-balanced-caption-profile-reversible",
    "currentSha256": "8e879105283e6ba8bdf975599805db59312ff03cf907170f7b393142a00b1825",
    "currentGitBlob": "b2761e20c5584429f3af5d47186f3dffc122a26c",
    "changes": [
      {
        "original": "",
        "reviewed": "import { inspectGuidedFlowSource } from \"./authored-guided-flow-plan\";\nimport { classicLocalSentences } from \"./native-classic-contract\";\n"
      },
      {
        "original": " const focusScenes=new Set<string>();\n",
        "reviewed": " const focusScenes=new Set<string>(),guidedScenes=new Set<string>();\n"
      },
      {
        "original": "",
        "reviewed": "     }else if(r.presentation===\"guided-flow-v1\"){\n       if(!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls||layout!==\"steps\"||image||headline.length>44)return refuse(\"Guided process requires a captioned landscape, no music or slide image, and a concise steps title\");\n       guidedScenes.add(sceneRef);\n"
      },
      {
        "original": "   return {sceneRef,durationMs,spec:sanitizeSlideSpec(specRaw),...(image?{image}:{}),...(narrated?{narration:txt(r.narration,250,\"Narration\")}:{})};\n",
        "reviewed": "   const spec=sanitizeSlideSpec(specRaw),narration=narrated?txt(r.narration,250,\"Narration\"):undefined;\n   if(guidedScenes.has(sceneRef)){\n     if(narration===undefined)return refuse(\"Guided narration required\");\n     const guided=inspectGuidedFlowSource({labels:spec.steps.map(s=>s.label),narration,sentences:classicLocalSentences(narration),durationMs});\n     if(!guided.ok)return refuse(sceneRef+\": \"+guided.reason);\n   }\n   return {sceneRef,durationMs,spec,...(image?{image}:{}),...(narration!==undefined?{narration}:{})};\n"
      },
      {
        "original": " if(captionProfile&&(!editorialScenes.size||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls))return refuse(\"Balanced captions require captioned landscape photo editorial Slides without music; turn off the profile to change format\");\n",
        "reviewed": " if(captionProfile&&(!(editorialScenes.size||guidedScenes.size)||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls))return refuse(\"Balanced captions require captioned landscape photo editorial Slides without music; turn off the profile to change format\");\n if(guidedScenes.size){\n   if(!narrated||focusScenes.size||controls||input.captions!==true||input.aspect!==\"16:9\")return refuse(\"Guided process requires captioned landscape narration and cannot share silent focus or soundtrack recipes\");\n   const guidedRows=rows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\"),...(guidedScenes.has(r.sceneRef)?{presentation:\"guided-flow-v1\" as const}:editorialScenes.has(r.sceneRef)?{presentation:editorialScenes.get(r.sceneRef)}:{})}));\n   const body={version:10 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),rows:guidedRows};\n   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};\n }\n"
      },
      {
        "original": " if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9)||(deck.version===2||deck.version===8||deck.version===9)&&deck.aspect!==\"16:9\"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!==\"16:9\"&&deck.aspect!==\"9:16\"||!Array.isArray(deck.rows)||typeof deck.fingerprint!==\"string\"||!hex.test(deck.fingerprint))return refuse(\"Corrupt authored deck\",409);\n",
        "reviewed": " if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10)||(deck.version===2||deck.version===8||deck.version===9||deck.version===10)&&deck.aspect!==\"16:9\"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!==\"16:9\"&&deck.aspect!==\"9:16\"||!Array.isArray(deck.rows)||typeof deck.fingerprint!==\"string\"||!hex.test(deck.fingerprint))return refuse(\"Corrupt authored deck\",409);\n"
      },
      {
        "original": "",
        "reviewed": " if(deck.version===10&&deck.audioMode!==\"narrated-captioned\")return refuse(\"Invalid guided audio mode\",409);\n"
      },
      {
        "original": " if(Object.keys(deck).some(k=>!(deck.version===9?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n",
        "reviewed": " if(Object.keys(deck).some(k=>!((deck.version===9||deck.version===10)?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n"
      },
      {
        "original": "     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9)return refuse(\"Legacy deck cannot carry an image\",409);\n",
        "reviewed": "     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10)return refuse(\"Legacy deck cannot carry an image\",409);\n"
      },
      {
        "original": "   if(r.presentation!==undefined&&(deck.version===8?r.presentation!==\"diagram-focus-v1\":deck.version===9?!isAuthoredPhotoEditorialRole(r.presentation):true))return refuse(\"Historical or mismatched deck cannot carry a photo presentation\",409);\n",
        "reviewed": "   if(r.presentation!==undefined&&(deck.version===8?r.presentation!==\"diagram-focus-v1\":deck.version===9?!isAuthoredPhotoEditorialRole(r.presentation):deck.version===10?r.presentation!==\"guided-flow-v1\"&&!isAuthoredPhotoEditorialRole(r.presentation):true))return refuse(\"Historical or mismatched deck cannot carry a photo presentation\",409);\n"
      },
      {
        "original": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...(deck.version===9&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n",
        "reviewed": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...((deck.version===9||deck.version===10)&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n"
      }
    ]
  },
  "src/lib/ibismuh/authored-slide-assets.ts": {
    "predecessorSha256": "17d1ab82edd2bf8293643d1458538ab9d24a11ac063ab169afcb52e9768b47fe",
    "predecessorGitBlob": "2f7230651c298f582ee3a6782b4df51d0473da1f",
    "predecessorKind": "V9-photo-editorial-reversible",
    "currentSha256": "bd9fecddfe004f51a19f9bb71c7116b6f4df34046d052b8c1c2b139624ce0da9",
    "currentGitBlob": "dee9b8ad84efd874bb259af6a7a0beea0359c149",
    "changes": [
      {
        "original": " if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9)return result;\n",
        "reviewed": " if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10)return result;\n"
      }
    ]
  }
} as const;
// V11: exact source-photo signal changes only, reverse to reviewed V10.
const v11SignalSourceLineage={
  "src/lib/ibismuh/authored-slides-source.ts": {
    "predecessorSha256": "8e879105283e6ba8bdf975599805db59312ff03cf907170f7b393142a00b1825",
    "predecessorGitBlob": "b2761e20c5584429f3af5d47186f3dffc122a26c",
    "currentSha256": "0cd06de1ec0f92efe09539e9aaa014a4ec32fabc4d003fe7aff485d47921445f",
    "currentGitBlob": "616469671437131b558416bc4316afe389dfcae7",
    "changes": [
      {
        "original": "import { isDeepStrictEqual } from \"node:util\";\nimport { sanitizeSlideSpec } from \"./slides\";\nimport { inspectGuidedFlowSource } from \"./authored-guided-flow-plan\";\nimport { classicLocalSentences } from \"./native-classic-contract\";\n",
        "reviewed": "import { isDeepStrictEqual } from \"node:util\";\nimport { sanitizeSlideSpec } from \"./slides\";\nimport {inspectPhotoSignalSource,validPhotoSignalSelection,type PhotoSignalSelection} from \"./authored-photo-signal\";\nimport { inspectGuidedFlowSource } from \"./authored-guided-flow-plan\";\nimport { classicLocalSentences } from \"./native-classic-contract\";\n"
      },
      {
        "original": " if(!Array.isArray(data)||data.length<(narrated?8:3)||data.length>(narrated?10:7))return refuse(narrated?\"Author 8\u201310 narrated slides\":\"Author 3\u20137 slides\");\n let total=0,images=0;\n const focusScenes=new Set<string>(),guidedScenes=new Set<string>();\n const editorialScenes=new Map<string,AuthoredPhotoEditorialRole>();\n const rows:(AuthoredSlideImageRow&{narration?:string})[]=data.map((entry,i)=>{\n   const r=obj(entry);exact(r,[\"durationMs\",\"layout\",\"headline\",\"steps\",\"bars\",\"source\",\"image\",\"presentation\",...(narrated?[\"narration\"]:[])]);\n   const durationMs=r.durationMs,layout=r.layout;\n   if(typeof durationMs!==\"number\"||!Number.isInteger(durationMs)||durationMs%1000!==0||durationMs<(narrated?6000:2000)||durationMs>(narrated?12000:8000))return refuse(narrated?\"Narrated slide duration must be 6\u201312 whole seconds\":\"Slide duration must be 2\u20138 whole seconds\");\n",
        "reviewed": " if(!Array.isArray(data)||data.length<(narrated?8:3)||data.length>(narrated?10:7))return refuse(narrated?\"Author 8\u201310 narrated slides\":\"Author 3\u20137 slides\");\n let total=0,images=0;\n const focusScenes=new Set<string>(),guidedScenes=new Set<string>(),photoSignals=new Map<string,PhotoSignalSelection>();\n const editorialScenes=new Map<string,AuthoredPhotoEditorialRole>();\n const rows:(AuthoredSlideImageRow&{narration?:string})[]=data.map((entry,i)=>{\n   const r=obj(entry);exact(r,[\"durationMs\",\"layout\",\"headline\",\"steps\",\"bars\",\"source\",\"image\",\"presentation\",\"photoSignal\",...(narrated?[\"narration\"]:[])]);\n   const durationMs=r.durationMs,layout=r.layout;\n   if(typeof durationMs!==\"number\"||!Number.isInteger(durationMs)||durationMs%1000!==0||durationMs<(narrated?6000:2000)||durationMs>(narrated?12000:8000))return refuse(narrated?\"Narrated slide duration must be 6\u201312 whole seconds\":\"Slide duration must be 2\u20138 whole seconds\");\n"
      },
      {
        "original": "     if(!guided.ok)return refuse(sceneRef+\": \"+guided.reason);\n   }\n   return {sceneRef,durationMs,spec,...(image?{image}:{}),...(narration!==undefined?{narration}:{})};\n });\n",
        "reviewed": "     if(!guided.ok)return refuse(sceneRef+\": \"+guided.reason);\n   }\n   if(r.photoSignal!==undefined){\n     if(!narration||!image||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls||r.presentation!==\"landscape-detail-v1\"||!validPhotoSignalSelection(r.photoSignal))return refuse(\"A reviewed photo highlight requires a captioned landscape editorial photo and local narration\");\n     const review=inspectPhotoSignalSource(r.photoSignal,image.contentHash,narration);if(!review.ok)return refuse(sceneRef+\": \"+review.reason);\n     photoSignals.set(sceneRef,{assetSha256:r.photoSignal.assetSha256,label:r.photoSignal.label,sentenceIndex:r.photoSignal.sentenceIndex,region:{...r.photoSignal.region}});\n   }\n   return {sceneRef,durationMs,spec,...(image?{image}:{}),...(narration!==undefined?{narration}:{})};\n });\n"
      },
      {
        "original": " if(bindings.size!==images)return refuse(\"Unexpected authored image binding\",409);\n if(captionProfile&&(!(editorialScenes.size||guidedScenes.size)||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls))return refuse(\"Balanced captions require captioned landscape photo editorial Slides without music; turn off the profile to change format\");\n if(guidedScenes.size){\n   if(!narrated||focusScenes.size||controls||input.captions!==true||input.aspect!==\"16:9\")return refuse(\"Guided process requires captioned landscape narration and cannot share silent focus or soundtrack recipes\");\n",
        "reviewed": " if(bindings.size!==images)return refuse(\"Unexpected authored image binding\",409);\n if(captionProfile&&(!(editorialScenes.size||guidedScenes.size)||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls))return refuse(\"Balanced captions require captioned landscape photo editorial Slides without music; turn off the profile to change format\");\n if(photoSignals.size){\n   if(!narrated||focusScenes.size||controls||input.captions!==true||input.aspect!==\"16:9\")return refuse(\"Reviewed photo highlights require captioned landscape narration without music\");\n   const signalRows=rows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\"),...(guidedScenes.has(r.sceneRef)?{presentation:\"guided-flow-v1\" as const}:editorialScenes.has(r.sceneRef)?{presentation:editorialScenes.get(r.sceneRef)}:{}),...(photoSignals.has(r.sceneRef)?{photoSignal:photoSignals.get(r.sceneRef)}:{})}));\n   const body={version:11 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),rows:signalRows};\n   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};\n }\n if(guidedScenes.size){\n   if(!narrated||focusScenes.size||controls||input.captions!==true||input.aspect!==\"16:9\")return refuse(\"Guided process requires captioned landscape narration and cannot share silent focus or soundtrack recipes\");\n"
      },
      {
        "original": "export function readAuthoredSlidesDeck(raw:string):AuthoredSlidesDeck {\n let deck:AuthoredSlidesDeck;try{deck=JSON.parse(raw);}catch{return refuse(\"Corrupt authored deck\",409);}\n if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10)||(deck.version===2||deck.version===8||deck.version===9||deck.version===10)&&deck.aspect!==\"16:9\"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!==\"16:9\"&&deck.aspect!==\"9:16\"||!Array.isArray(deck.rows)||typeof deck.fingerprint!==\"string\"||!hex.test(deck.fingerprint))return refuse(\"Corrupt authored deck\",409);\n // Exact version shape: version 1 must never acquire a canvas key.\n if(deck.version===10&&deck.audioMode!==\"narrated-captioned\")return refuse(\"Invalid guided audio mode\",409);\n if(deck.version===9&&deck.audioMode!==\"silent\"&&deck.audioMode!==\"narrated-captioned\")return refuse(\"Invalid editorial audio mode\",409);\n if(Object.keys(deck).some(k=>!((deck.version===9||deck.version===10)?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n // Reconstruct original author input, revalidate complete normalized spec.\n const bindings=new Map<string,AuthoredSlideImageBinding>();\n",
        "reviewed": "export function readAuthoredSlidesDeck(raw:string):AuthoredSlidesDeck {\n let deck:AuthoredSlidesDeck;try{deck=JSON.parse(raw);}catch{return refuse(\"Corrupt authored deck\",409);}\n if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10&&deck.version!==11)||(deck.version===2||deck.version===8||deck.version===9||deck.version===10||deck.version===11)&&deck.aspect!==\"16:9\"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!==\"16:9\"&&deck.aspect!==\"9:16\"||!Array.isArray(deck.rows)||typeof deck.fingerprint!==\"string\"||!hex.test(deck.fingerprint))return refuse(\"Corrupt authored deck\",409);\n // Exact version shape: version 1 must never acquire a canvas key.\n if((deck.version===10||deck.version===11)&&deck.audioMode!==\"narrated-captioned\")return refuse(\"Invalid guided audio mode\",409);\n if(deck.version===9&&deck.audioMode!==\"silent\"&&deck.audioMode!==\"narrated-captioned\")return refuse(\"Invalid editorial audio mode\",409);\n if(Object.keys(deck).some(k=>!((deck.version===9||deck.version===10||deck.version===11)?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n // Reconstruct original author input, revalidate complete normalized spec.\n const bindings=new Map<string,AuthoredSlideImageBinding>();\n"
      },
      {
        "original": "   if(!s||![\"statement\",\"steps\",\"bars\",\"photo\"].includes(s.layout))return refuse(\"Invalid deck layout\",409);\n   if(r.image!==undefined){\n     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10)return refuse(\"Legacy deck cannot carry an image\",409);\n     bindings.set(r.sceneRef,validateAuthoredImageBinding(r.image));\n   }\n   if(r.presentation!==undefined&&(deck.version===8?r.presentation!==\"diagram-focus-v1\":deck.version===9?!isAuthoredPhotoEditorialRole(r.presentation):deck.version===10?r.presentation!==\"guided-flow-v1\"&&!isAuthoredPhotoEditorialRole(r.presentation):true))return refuse(\"Historical or mismatched deck cannot carry a photo presentation\",409);\n   return {durationMs:r.durationMs,layout:s.layout as AuthoredSlideInput[\"layout\"],headline:s.headline,\n    ...(r.presentation!==undefined?{presentation:r.presentation}:{}),\n    ...(r.image?{image:{assetId:r.image.assetId,fit:r.image.fit}}:{}),\n    ...(\"narration\" in r?{narration:r.narration}:{}),\n",
        "reviewed": "   if(!s||![\"statement\",\"steps\",\"bars\",\"photo\"].includes(s.layout))return refuse(\"Invalid deck layout\",409);\n   if(r.image!==undefined){\n     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10&&deck.version!==11)return refuse(\"Legacy deck cannot carry an image\",409);\n     bindings.set(r.sceneRef,validateAuthoredImageBinding(r.image));\n   }\n   if(r.presentation!==undefined&&(deck.version===8?r.presentation!==\"diagram-focus-v1\":deck.version===9?!isAuthoredPhotoEditorialRole(r.presentation):(deck.version===10||deck.version===11)?r.presentation!==\"guided-flow-v1\"&&!isAuthoredPhotoEditorialRole(r.presentation):true))return refuse(\"Historical or mismatched deck cannot carry a photo presentation\",409);\n   return {durationMs:r.durationMs,layout:s.layout as AuthoredSlideInput[\"layout\"],headline:s.headline,\n    ...(r.presentation!==undefined?{presentation:r.presentation}:{}),\n    ...(r.photoSignal!==undefined?{photoSignal:r.photoSignal}:{}),\n    ...(r.image?{image:{assetId:r.image.assetId,fit:r.image.fit}}:{}),\n    ...(\"narration\" in r?{narration:r.narration}:{}),\n"
      },
      {
        "original": "    ...(s.layout===\"bars\"?{bars:s.bars.map(x=>({label:x.label,value:Number(x.valueText)})),source:s.source??\"\"}:{})};\n });\n const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...((deck.version===9||deck.version===10)&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n if(!isDeepStrictEqual(expected,deck))return refuse(\"Authored deck fingerprint or normalized content changed\",409);\n return deck;\n",
        "reviewed": "    ...(s.layout===\"bars\"?{bars:s.bars.map(x=>({label:x.label,value:Number(x.valueText)})),source:s.source??\"\"}:{})};\n });\n const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...((deck.version===9||deck.version===10||deck.version===11)&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n if(!isDeepStrictEqual(expected,deck))return refuse(\"Authored deck fingerprint or normalized content changed\",409);\n return deck;\n"
      }
    ]
  },
  "src/lib/ibismuh/authored-slide-assets.ts": {
    "predecessorSha256": "bd9fecddfe004f51a19f9bb71c7116b6f4df34046d052b8c1c2b139624ce0da9",
    "predecessorGitBlob": "dee9b8ad84efd874bb259af6a7a0beea0359c149",
    "currentSha256": "5c7c601ead6f8d466856e586f5b34aa11ae3835e188c9b99abff931d80dc0b8f",
    "currentGitBlob": "e5c4c9be5a075b00aca4cef7e965ae58f9e6f292",
    "changes": [
      {
        "original": "export async function verifyAuthoredDeckImages(deck:AuthoredSlidesDeck,verifyBytes:boolean,client:CatalogReader=db,scratch?:string):Promise<Map<string,AuthoredRenderImage>>{\n const result=new Map<string,AuthoredRenderImage>();\n if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10)return result;\n const rows=new Map<string,MediaAsset>(),verified=new Set<string>(),copies=new Map<string,Buffer>(),remaining=new Map<string,number>();\n if(scratch)for(const scene of deck.rows){if(scene.image)remaining.set(scene.image.assetId,(remaining.get(scene.image.assetId)??0)+1);}\n",
        "reviewed": "export async function verifyAuthoredDeckImages(deck:AuthoredSlidesDeck,verifyBytes:boolean,client:CatalogReader=db,scratch?:string):Promise<Map<string,AuthoredRenderImage>>{\n const result=new Map<string,AuthoredRenderImage>();\n if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10&&deck.version!==11)return result;\n const rows=new Map<string,MediaAsset>(),verified=new Set<string>(),copies=new Map<string,Buffer>(),remaining=new Map<string,number>();\n if(scratch)for(const scene of deck.rows){if(scene.image)remaining.set(scene.image.assetId,(remaining.get(scene.image.assetId)??0)+1);}\n"
      }
    ]
  }
} as const;
// Explicit short narrated format: only the exact reviewed source patch reverses to V11.
const v11ShortDurationSourceLineage={
  "predecessorSha256": "0cd06de1ec0f92efe09539e9aaa014a4ec32fabc4d003fe7aff485d47921445f",
  "predecessorGitBlob": "616469671437131b558416bc4316afe389dfcae7",
  "currentSha256": "e29018a7326cd326431f21b80db4e77669dbbad00289f7ad03a00b34b01a3ce3",
  "currentGitBlob": "098787c4d1d718453c4415143aa5c84087a4a63c",
  "changes": [
    {
      "original": "import { diagramFocusEligible,isAuthoredPhotoEditorialRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck } from \"./authored-slides-contract\";\n",
      "reviewed": "import { diagramFocusEligible,isAuthoredPhotoEditorialRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck,authoredDurationProfile,SHORT_NARRATED_DURATION_PROFILE,AUTHORED_NARRATED_MIN_MS,AUTHORED_SHORT_NARRATED_MIN_MS } from \"./authored-slides-contract\";\n"
    },
    {
      "original": " const input=obj(raw);exact(input,[\"topic\",\"rows\",\"aspect\",\"voice\",\"captions\",\"music\",\"captionProfile\"]);\n",
      "reviewed": " const input=obj(raw);exact(input,[\"topic\",\"rows\",\"aspect\",\"voice\",\"captions\",\"music\",\"captionProfile\",\"durationProfile\"]);\n"
    },
    {
      "original": "",
      "reviewed": " const durationProfile=input.durationProfile??null;if(durationProfile!==null&&durationProfile!==SHORT_NARRATED_DURATION_PROFILE)return refuse(\"Unknown authored duration profile\");\n"
    },
    {
      "original": "",
      "reviewed": " if(durationProfile&&(!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls))return refuse(\"Short narrated timing requires captioned landscape local narration without music\");\n"
    },
    {
      "original": " if(narrated?(total<60_000||total>90_000):total>30_000)return refuse(narrated?\"Narrated deck duration must be 60–90 seconds\":\"Deck duration exceeds 30 seconds\");\n",
      "reviewed": " const minMs=durationProfile?AUTHORED_SHORT_NARRATED_MIN_MS:AUTHORED_NARRATED_MIN_MS;\n if(narrated?(total<minMs||total>90_000):total>30_000)return refuse(narrated?`Narrated deck duration must be ${minMs/1000}–90 seconds`:\"Deck duration exceeds 30 seconds\");\n"
    },
    {
      "original": "   const body={version:11 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),rows:signalRows};\n",
      "reviewed": "   const body={version:11 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(durationProfile?{durationProfile}:{}),rows:signalRows};\n"
    },
    {
      "original": "   const body={version:10 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),rows:guidedRows};\n",
      "reviewed": "   const body={version:10 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(durationProfile?{durationProfile}:{}),rows:guidedRows};\n"
    },
    {
      "original": "     const body={version:9 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),rows:editorialRows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n",
      "reviewed": "     const body={version:9 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(durationProfile?{durationProfile}:{}),rows:editorialRows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n"
    },
    {
      "original": "   const body={version:5 as const,aspect:input.aspect===\"16:9\"?\"16:9\" as const:\"9:16\" as const,voice,captionMode:\"burned\" as const,rows:rows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n",
      "reviewed": "   const body={version:5 as const,aspect:input.aspect===\"16:9\"?\"16:9\" as const:\"9:16\" as const,voice,captionMode:\"burned\" as const,...(durationProfile?{durationProfile}:{}),rows:rows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n"
    },
    {
      "original": " if(Object.keys(deck).some(k=>!((deck.version===9||deck.version===10||deck.version===11)?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n",
      "reviewed": " if(Object.keys(deck).some(k=>!((deck.version===9||deck.version===10||deck.version===11)?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"durationProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"durationProfile\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n"
    },
    {
      "original": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...((deck.version===9||deck.version===10||deck.version===11)&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n",
      "reviewed": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...((deck.version===9||deck.version===10||deck.version===11)&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(authoredDurationProfile(deck)?{durationProfile:authoredDurationProfile(deck)}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n"
    }
  ]
} as const;
// Exact additive feature-role admission; preserve all prior source hashes.
const v11PremiumPhotoSourceLineage={
  "predecessorSha256": "e29018a7326cd326431f21b80db4e77669dbbad00289f7ad03a00b34b01a3ce3",
  "predecessorGitBlob": "098787c4d1d718453c4415143aa5c84087a4a63c",
  "currentSha256": "cb0094c1e58bd03e3bcb60b3b00874a17a2c989a9d302d4fa74ebae16cc24f70",
  "currentGitBlob": "b5d6ff392a2cc2d5a87ca7ed76acba7d22580390",
  "changes": [
    {
      "original": "import { diagramFocusEligible,isAuthoredPhotoEditorialRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck,authoredDurationProfile,SHORT_NARRATED_DURATION_PROFILE,AUTHORED_NARRATED_MIN_MS,AUTHORED_SHORT_NARRATED_MIN_MS } from \"./authored-slides-contract\";\n",
      "reviewed": "import { diagramFocusEligible,isAuthoredPhotoEditorialRole,isLandscapePhotoSignalRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck,authoredDurationProfile,SHORT_NARRATED_DURATION_PROFILE,AUTHORED_NARRATED_MIN_MS,AUTHORED_SHORT_NARRATED_MIN_MS } from \"./authored-slides-contract\";\n"
    },
    {
      "original": "     if(!narration||!image||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls||r.presentation!==\"landscape-detail-v1\"||!validPhotoSignalSelection(r.photoSignal))return refuse(\"A reviewed photo highlight requires a captioned landscape editorial photo and local narration\");\n",
      "reviewed": "     if(!narration||!image||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls||!isLandscapePhotoSignalRole(r.presentation)||!validPhotoSignalSelection(r.photoSignal))return refuse(\"A reviewed photo highlight requires a captioned landscape editorial photo and local narration\");\n"
    }
  ]
} as const;
// Exact caption-appearance admission only; previous fingerprints remain pinned.
const v11CinemaCaptionSourceLineage={
  "predecessorSha256": "cb0094c1e58bd03e3bcb60b3b00874a17a2c989a9d302d4fa74ebae16cc24f70",
  "predecessorGitBlob": "b5d6ff392a2cc2d5a87ca7ed76acba7d22580390",
  "currentSha256": "4c64c7e4f9ab18d032b305f8ea9247a0f78fd2bf8fb75ad0e3f7208d5e9077e4",
  "currentGitBlob": "6a3deb1c9932e3ac94229e3e2ae6632a828d6446",
  "changes": [
    {
      "original": "import { diagramFocusEligible,isAuthoredPhotoEditorialRole,isLandscapePhotoSignalRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck,authoredDurationProfile,SHORT_NARRATED_DURATION_PROFILE,AUTHORED_NARRATED_MIN_MS,AUTHORED_SHORT_NARRATED_MIN_MS } from \"./authored-slides-contract\";\n",
      "reviewed": "import { diagramFocusEligible,isAuthoredPhotoEditorialRole,isLandscapePhotoSignalRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck,authoredDurationProfile,authoredCaptionAppearance,CINEMATIC_CAPTION_APPEARANCE,SHORT_NARRATED_DURATION_PROFILE,AUTHORED_NARRATED_MIN_MS,AUTHORED_SHORT_NARRATED_MIN_MS } from \"./authored-slides-contract\";\n"
    },
    {
      "original": " const input=obj(raw);exact(input,[\"topic\",\"rows\",\"aspect\",\"voice\",\"captions\",\"music\",\"captionProfile\",\"durationProfile\"]);\n",
      "reviewed": " const input=obj(raw);exact(input,[\"topic\",\"rows\",\"aspect\",\"voice\",\"captions\",\"music\",\"captionProfile\",\"captionAppearance\",\"durationProfile\"]);\n"
    },
    {
      "original": "",
      "reviewed": " const captionAppearance=input.captionAppearance??null;if(captionAppearance!==null&&captionAppearance!==CINEMATIC_CAPTION_APPEARANCE)return refuse(\"Unknown authored caption appearance\");\n"
    },
    {
      "original": "",
      "reviewed": " if(captionAppearance&&(!(editorialScenes.size||guidedScenes.size)||!narrated||input.captions!==true||input.aspect!==\"16:9\"||controls))return refuse(\"Cinematic captions require captioned landscape editorial or guided Slides without music\");\n"
    },
    {
      "original": "   const body={version:11 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(durationProfile?{durationProfile}:{}),rows:signalRows};\n",
      "reviewed": "   const body={version:11 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(captionAppearance?{captionAppearance}:{}),...(durationProfile?{durationProfile}:{}),rows:signalRows};\n"
    },
    {
      "original": "   const body={version:10 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(durationProfile?{durationProfile}:{}),rows:guidedRows};\n",
      "reviewed": "   const body={version:10 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(captionAppearance?{captionAppearance}:{}),...(durationProfile?{durationProfile}:{}),rows:guidedRows};\n"
    },
    {
      "original": "     const body={version:9 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(durationProfile?{durationProfile}:{}),rows:editorialRows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n",
      "reviewed": "     const body={version:9 as const,audioMode:\"narrated-captioned\" as const,aspect:\"16:9\" as const,voice,captionMode:\"burned\" as const,...(captionProfile?{captionProfile:\"balanced-readable-v1\" as const}:{}),...(captionAppearance?{captionAppearance}:{}),...(durationProfile?{durationProfile}:{}),rows:editorialRows.map(r=>({...r,narration:r.narration??refuse(\"Narration required\")}))};\n"
    },
    {
      "original": " if(Object.keys(deck).some(k=>!((deck.version===9||deck.version===10||deck.version===11)?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"durationProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"durationProfile\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n",
      "reviewed": " if(Object.keys(deck).some(k=>!((deck.version===9||deck.version===10||deck.version===11)?(deck.audioMode===\"silent\"?[\"version\",\"audioMode\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"audioMode\",\"aspect\",\"voice\",\"captionMode\",\"captionProfile\",\"captionAppearance\",\"durationProfile\",\"rows\",\"fingerprint\"]):deck.version===6?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"music\",\"rows\",\"fingerprint\"]:deck.version===5?[\"version\",\"aspect\",\"voice\",\"captionMode\",\"durationProfile\",\"rows\",\"fingerprint\"]:deck.version===4?[\"version\",\"aspect\",\"voice\",\"rows\",\"fingerprint\"]:deck.version!==1?[\"version\",\"aspect\",\"rows\",\"fingerprint\"]:[\"version\",\"rows\",\"fingerprint\"]).includes(k)))return refuse(\"Unknown authored deck field\",409);\n"
    },
    {
      "original": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...((deck.version===9||deck.version===10||deck.version===11)&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(authoredDurationProfile(deck)?{durationProfile:authoredDurationProfile(deck)}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n",
      "reviewed": " const expected=authorSlides({topic:\"Verification\",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...((deck.version===9||deck.version===10||deck.version===11)&&deck.audioMode===\"narrated-captioned\"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(authoredCaptionAppearance(deck)?{captionAppearance:authoredCaptionAppearance(deck)}:{}),...(authoredDurationProfile(deck)?{durationProfile:authoredDurationProfile(deck)}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;\n"
    }
  ]
} as const;
export function verifySL02DV8SourceLineage(path:keyof typeof v8SourceLineage,current:string,expected:string):{kind:string;originalSha256:string;currentSha256:string;currentGitBlob:string}{
 const pinned=v8SourceLineage[path];
 assert.ok(pinned,"Unknown V8 source lineage path");
 assert.equal(expected,pinned.originalSha256,"Unexpected frozen V8 source lineage");
 const currentSha256=sha(current),currentGitBlob=blob(current);
 if(path==="src/lib/ibismuh/authored-slides-source.ts"&&currentSha256===v11CinemaCaptionSourceLineage.currentSha256){
  const profile=v11CinemaCaptionSourceLineage;
  assert.equal(currentGitBlob,profile.currentGitBlob,"Reviewed cinematic caption source blob changed");
  const prior=reverseExact(current,profile.changes);
  assert.equal(sha(prior),profile.predecessorSha256,"Cinematic caption source must reverse to exact premium photo SHA");
  assert.equal(blob(prior),profile.predecessorGitBlob,"Cinematic caption source must reverse to exact premium photo Git blob");
  assert.equal(verifySL02DV8SourceLineage(path,prior,expected).kind,"V11-premium-photo-reversible");
  return {kind:"V11-cinema-caption-reversible",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
 }
 if(path==="src/lib/ibismuh/authored-slides-source.ts"&&currentSha256===v11PremiumPhotoSourceLineage.currentSha256){
  const profile=v11PremiumPhotoSourceLineage;
  assert.equal(currentGitBlob,profile.currentGitBlob,"Reviewed premium photo source blob changed");
  const prior=reverseExact(current,profile.changes);
  assert.equal(sha(prior),profile.predecessorSha256,"Premium photo source must reverse to exact short-duration SHA");
  assert.equal(blob(prior),profile.predecessorGitBlob,"Premium photo source must reverse to exact short-duration Git blob");
  assert.equal(verifySL02DV8SourceLineage(path,prior,expected).kind,"V11-short-duration-profile-reversible");
  return {kind:"V11-premium-photo-reversible",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
 }
 if(path==="src/lib/ibismuh/authored-slides-source.ts"&&currentSha256===v11ShortDurationSourceLineage.currentSha256){
  const profile=v11ShortDurationSourceLineage;
  assert.equal(currentGitBlob,profile.currentGitBlob,"Reviewed short duration source blob changed");
  const prior=reverseExact(current,profile.changes);
  assert.equal(sha(prior),profile.predecessorSha256,"Short duration source must reverse to exact V11 SHA");
  assert.equal(blob(prior),profile.predecessorGitBlob,"Short duration source must reverse to exact V11 Git blob");
  assert.equal(verifySL02DV8SourceLineage(path,prior,expected).kind,"V11-photo-signal-reversible");
  return {kind:"V11-short-duration-profile-reversible",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
 }
 const signal=v11SignalSourceLineage[path];
 if(currentSha256===signal.currentSha256){
  assert.equal(currentGitBlob,signal.currentGitBlob,"Reviewed V11 signal source blob changed");
  const prior=reverseExact(current,signal.changes);
  assert.equal(sha(prior),signal.predecessorSha256,"Signal source must reverse to exact V10 SHA");
  assert.equal(blob(prior),signal.predecessorGitBlob,"Signal source must reverse to exact V10 Git blob");
  assert.equal(verifySL02DV8SourceLineage(path,prior,expected).kind,"V10-guided-process-reversible");
  return {kind:"V11-photo-signal-reversible",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
 }
 const guided=v10GuidedSourceLineage[path];
 if(currentSha256===guided.currentSha256){
  assert.equal(currentGitBlob,guided.currentGitBlob,"Reviewed V10 guided source blob changed");
  const prior=reverseExact(current,guided.changes);
  assert.equal(sha(prior),guided.predecessorSha256,"Guided source must reverse to exact V9 SHA");
  assert.equal(blob(prior),guided.predecessorGitBlob,"Guided source must reverse to exact V9 Git blob");
  assert.equal(verifySL02DV8SourceLineage(path,prior,expected).kind,guided.predecessorKind);
  return {kind:"V10-guided-process-reversible",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
 }
 if(path==="src/lib/ibismuh/authored-slides-source.ts"&&currentSha256===v9BalancedCaptionSourceLineage.currentSha256){
  const profile=v9BalancedCaptionSourceLineage;
  assert.equal(currentGitBlob,profile.currentGitBlob,"Reviewed balanced caption source blob changed");
  const prior=reverseExact(current,profile.changes);
  assert.equal(sha(prior),profile.predecessorSha256,"Balanced caption source must reverse to exact V9 SHA");
  assert.equal(blob(prior),profile.predecessorGitBlob,"Balanced caption source must reverse to exact V9 Git blob");
  assert.equal(verifySL02DV8SourceLineage(path,prior,expected).kind,"V9-photo-editorial-reversible");
  return {kind:"V9-balanced-caption-profile-reversible",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
 }
 const v9=v9SourceLineage[path];
 if(currentSha256===v9.currentSha256){
  assert.equal(currentGitBlob,v9.currentGitBlob,"Reviewed V9 source blob changed");
  const prior=reverseExact(current,v9.changes);
  assert.equal(sha(prior),v9.predecessorSha256,"V9 source must reverse to exact V8 SHA");assert.equal(blob(prior),v9.predecessorGitBlob,"V9 source must reverse to exact V8 Git blob");
  assert.equal(verifySL02DV8SourceLineage(path,prior,expected).kind,"V8-diagram-focus-reversible");
  return {kind:"V9-photo-editorial-reversible",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
 }
 if(currentSha256===pinned.originalSha256){
  assert.equal(currentGitBlob,pinned.originalGitBlob,"Original frozen V8 predecessor blob changed");
  return {kind:"original",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
 }
 assert.equal(currentSha256,pinned.currentSha256,"Unreviewed V8 source change: "+path);
 assert.equal(currentGitBlob,pinned.currentGitBlob,"Reviewed V8 source blob changed");
 const original=reverseExact(current,pinned.changes);
 assert.equal(sha(original),pinned.originalSha256,"V8 source must reverse to frozen SHA");
 assert.equal(blob(original),pinned.originalGitBlob,"V8 source must reverse to frozen Git blob");
 return {kind:"V8-diagram-focus-reversible",originalSha256:pinned.originalSha256,currentSha256,currentGitBlob};
}

// Exact one-line fixture scope addition; no frozen direction data changed.
export function verifySL02DAuthFixtureLineage(current:string,expected:string){
 assert.equal(expected,"30fcad1d969826394ed78922bbbed77ff961b6d09dedd02f3e2b20e8f4feab93","Unexpected frozen SL02D auth fixture");
 assert.equal(sha(current),"11618424a88836f631a17902a86f9a0c1fe2d230e7f5d8cf45f3aca30cf59571","Unreviewed SL02D auth fixture");
 assert.equal(blob(current),"454a1976fdc0d6f963bcde68b236c5ad112dd9be");
 const prior=reverseExact(current,[{original:"const tokenRow=await db.apiToken.create({data:{userId:user.id,jti:",reviewed:"const tokenRow=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:"}]);
 assert.equal(sha(prior),expected);
 assert.equal(blob(prior),"05bcd52f145fb9e01f28199fda42d306b64ca67b");
 return {originalSha256:expected,currentSha256:sha(current),currentGitBlob:blob(current)};
}

// Headline selection changes live direction only. The historical projection
// consumes the original receipt and current unchanged explicit-step parser.
// Refuse any other change to the frozen main module or its new helper.
const headlineDirectionChanges:readonly Change[]=[
  {
    "original": "import { canonicalStringify,sha256Hex } from \"./canonical\";\nimport { atomizeNarration } from \"./planners/story\";\nimport { estimateNarrationMs } from \"./planners\";\nimport { exact,obj,refuse,authorSlides } from \"./authored-slides-source\";\nimport { authoredSlideAssetDTO,authoredSlideAssetEligible } from \"./authored-slide-assets\";\nimport { assertCtx } from \"./tenant\";\n",
    "reviewed": "import { canonicalStringify,sha256Hex } from \"./canonical\";\nimport { atomizeNarration } from \"./planners/story\";\nimport { estimateNarrationMs } from \"./planners\";\nimport { completeDirectionSourceRows, COMPLETE_HEADLINE_REVIEW_PREFIX, selectDirectionHeadline } from \"./authored-slide-direction-headline\";\nimport { exact,obj,refuse,authorSlides } from \"./authored-slides-source\";\nimport { authoredSlideAssetDTO,authoredSlideAssetEligible } from \"./authored-slide-assets\";\nimport { assertCtx } from \"./tenant\";\n"
  },
  {
    "original": "    .sort((a,b)=>b.overlap.length-a.overlap.length||a.asset.assetId.localeCompare(b.asset.assetId)).slice(0,3)\n    .map(c=>({asset:c.asset,matchReason:\"Catalog metadata overlap: \"+c.overlap.slice(0,5).join(\", \")+\" (review actual photo)\"}));\n}\nfunction headline(narration:string,variant:0|1):string{\n  const words=narration.split(\" \");\n  // A literal contiguous excerpt, never an invented assertion. For a short\n  // clause keep enough context; for longer text prefer 3\u20139 words.\n  const limit=Math.min(9,Math.max(3,Math.ceil(words.length*.6)));\n  const selected=variant===0?words:[...words].reverse();\n  const group:string[]=[];\n  for(const word of selected){\n    if([...group,word].join(\" \").length>80)break;\n    group.push(word);\n    if(group.length>=limit)break;\n  }\n  if(!group.length)return refuse(\"A source token is too long for the slide headline\");\n  return (variant===0?group:group.reverse()).join(\" \");\n}\nexport function explicitDirectionSteps(narration:string):string[]|undefined{\n  // Only explicit ordering markers justify numbered cards. Keep the literal\n  // full short source fragments, including qualifiers, with no invented data.\n",
    "reviewed": "    .sort((a,b)=>b.overlap.length-a.overlap.length||a.asset.assetId.localeCompare(b.asset.assetId)).slice(0,3)\n    .map(c=>({asset:c.asset,matchReason:\"Catalog metadata overlap: \"+c.overlap.slice(0,5).join(\", \")+\" (review actual photo)\"}));\n}\nexport function explicitDirectionSteps(narration:string):string[]|undefined{\n  // Only explicit ordering markers justify numbered cards. Keep the literal\n  // full short source fragments, including qualifiers, with no invented data.\n"
  },
  {
    "original": "  }\n  return steps;\n}\nfunction propose(g:Group,index:number,total:number,input:AuthoredSlideDirectionInput,available:Candidate[],variant:0|1):AuthoredSlideDirectionRow{\n const role=index===0?\"opening\":index===total-1?\"closing\":\"development\";\n const hint=headline(g.narration,variant);\n const steps=index>0&&variant===0?explicitDirectionSteps(g.narration):undefined;\n const objective=(role===\"opening\"?\"Orient the audience\":role===\"closing\"?\"Close the supplied explanation\":steps?\"Present the supplied ordered actions\":\"Explain the source point\")+\" for \"+input.audience+\" (\"+input.purpose+\") using this source excerpt: \u201c\"+hint+\"\u201d.\";\n const candidates=input.contentPolicy===\"standard\"?candidateMatches(g.narration,available):[];\n return {sceneRef:\"s\"+(index+1),role,objective,headline:hint,layout:steps?\"steps\":\"statement\",...(steps?{steps}:{}),...g,\n   visualBrief:input.contentPolicy===\"sensitive\"?\"Text-only treatment; avoid depicting people or unreviewed sensitive subjects.\":variant===0?\"Show the subject described in this exact source excerpt: \u201c\"+hint+\"\u201d. Review the image before selecting.\":\"Consider a simple text card or a different literal image for: \u201c\"+hint+\"\u201d. Review factual and visual context.\",\n   candidates,timing:\"estimated\",motionSuggestion:steps?\"Use the existing numbered step reveal, preserving the source order.\":variant===0?\"Use the existing restrained kinetic text reveal and cut.\":\"Consider the existing simpler text presentation; no new transition is applied.\",variant};\n}\ntype DraftBody=Omit<AuthoredSlideDirectionDraft,\"draftFingerprint\">;\nfunction seal(body:DraftBody,orgId:string,userId:string,secret:string):AuthoredSlideDirectionDraft{\n",
    "reviewed": "  }\n  return steps;\n}\nfunction propose(g:Group,index:number,total:number,input:AuthoredSlideDirectionInput,available:Candidate[],variant:0|1,completeSource:boolean):AuthoredSlideDirectionRow{\n const role=index===0?\"opening\":index===total-1?\"closing\":\"development\";\n const candidates=input.contentPolicy===\"standard\"?candidateMatches(g.narration,available):[];\n const choice=selectDirectionHeadline({narration:g.narration,variant,contentPolicy:input.contentPolicy,completeSource,photoCandidate:candidates.length>0});\n if(!choice)return refuse(\"A source token is too long for the slide headline\");\n const hint=choice.text;\n const steps=index>0&&variant===0?explicitDirectionSteps(g.narration):undefined;\n const objective=(role===\"opening\"?\"Orient the audience\":role===\"closing\"?\"Close the supplied explanation\":steps?\"Present the supplied ordered actions\":\"Explain the source point\")+\" for \"+input.audience+\" (\"+input.purpose+\") using this source excerpt: \u201c\"+hint+\"\u201d.\";\n return {sceneRef:\"s\"+(index+1),role,objective,headline:hint,layout:steps?\"steps\":\"statement\",...(steps?{steps}:{}),...g,\n   visualBrief:input.contentPolicy===\"sensitive\"?\"Text-only treatment; avoid depicting people or unreviewed sensitive subjects.\":variant===0?\"Show the subject described in this exact source excerpt: \u201c\"+hint+\"\u201d. Review the image before selecting.\":\"Consider a simple text card or a different literal image for: \u201c\"+hint+\"\u201d. Review factual and visual context.\",\n   candidates,timing:\"estimated\",motionSuggestion:steps?\"Use the existing numbered step reveal, preserving the source order.\":variant===0?\"Use the existing restrained kinetic text reveal and cut.\":\"Consider the existing simpler text presentation; no new transition is applied.\",variant};\n}\nfunction directionWarnings(input:AuthoredSlideDirectionInput,rows:AuthoredSlideDirectionRow[],completeSource:readonly boolean[]):string[]{\n const incomplete:string[]=[],cues:string[]=[];\n for(const [i,row] of rows.entries()){\n  const selected=selectDirectionHeadline({narration:row.narration,variant:row.variant,contentPolicy:input.contentPolicy,completeSource:completeSource[i],photoCandidate:row.candidates.length>0});\n  if(!selected||selected.text!==row.headline||selected.kind===\"review-fragment\")incomplete.push(row.sceneRef);\n  else if(selected.kind===\"topic-cue\")cues.push(row.sceneRef);\n }\n return [\"Rule-based suggestions only; factual source has not been independently checked.\",\"Headlines are source excerpts; review context and complete narration before applying.\",\"Estimated speech must fit actual measured local narration before final approval.\",\"Image candidates reflect metadata, not verified semantic suitability. No image is selected automatically. Music is off.\",\n   ...(cues.length?[\"Review topic cues in \"+cues.join(\", \")+\": exact short source phrases, not standalone factual claims. Check the full narration and actual photo.\"]:[]),\n   ...(incomplete.length?[COMPLETE_HEADLINE_REVIEW_PREFIX+incomplete.join(\", \")+\": no complete compact source message or conservative topic cue was chosen. These literal excerpts may not express a complete idea; edit before approval.\"]:[]),\n   ...(hasMidAtomCuts(input.script,rows)?[\"No complete-atom arrangement fits the current slide/time limits; some narration splits inside a source sentence or unrecognized boundary. Review before applying.\"]:[])];\n}\ntype DraftBody=Omit<AuthoredSlideDirectionDraft,\"draftFingerprint\">;\nfunction seal(body:DraftBody,orgId:string,userId:string,secret:string):AuthoredSlideDirectionDraft{\n"
  },
  {
    "original": " if(r.action===\"direct\"){\n   exact(r,[\"action\",...inputKeys]);const input=parseDirectionInput(Object.fromEntries(inputKeys.map(k=>[k,r[k]])));\n   const groups=groupDirectionScript(input.script),available=await catalog(input.contentPolicy);\n   const rows=groups.map((g,i)=>propose(g,i,groups.length,input,available,0));\n   validateCreatorShape(input,rows);\n   return seal({...input,version:1,method:\"rule-based\",catalogFingerprint:sha256Hex(canonicalStringify(available)),rows,musicSuggestion:\"off\",\n     warnings:[\"Rule-based suggestions only; factual source has not been independently checked.\",\"Headlines are source excerpts; review context and complete narration before applying.\",\"Estimated speech must fit actual measured local narration before final approval.\",\"Image candidates reflect metadata, not verified semantic suitability. No image is selected automatically. Music is off.\",\n       ...(hasMidAtomCuts(input.script,groups)?[\"No complete-atom arrangement fits the current slide/time limits; some narration splits inside a source sentence or unrecognized boundary. Review before applying.\"]:[])]},ctx.organizationId,ctx.userId,secret);\n }\n if(r.action!==\"regenerate\")return refuse(\"Unsupported direction action\");\n exact(r,[\"action\",\"draft\",\"sceneRef\",\"expectedFingerprint\"]);\n",
    "reviewed": " if(r.action===\"direct\"){\n   exact(r,[\"action\",...inputKeys]);const input=parseDirectionInput(Object.fromEntries(inputKeys.map(k=>[k,r[k]])));\n   const groups=groupDirectionScript(input.script),available=await catalog(input.contentPolicy);\n   const completeSource=completeDirectionSourceRows(input.script,groups,atomizeNarration(input.script));\n   const rows=groups.map((g,i)=>propose(g,i,groups.length,input,available,0,completeSource[i]));\n   validateCreatorShape(input,rows);\n   return seal({...input,version:1,method:\"rule-based\",catalogFingerprint:sha256Hex(canonicalStringify(available)),rows,musicSuggestion:\"off\",\n     warnings:directionWarnings(input,rows,completeSource)},ctx.organizationId,ctx.userId,secret);\n }\n if(r.action!==\"regenerate\")return refuse(\"Unsupported direction action\");\n exact(r,[\"action\",\"draft\",\"sceneRef\",\"expectedFingerprint\"]);\n"
  },
  {
    "original": " const i=draft.rows.findIndex(row=>row.sceneRef===r.sceneRef);\n if(i<0)return refuse(\"Unknown scene reference\",409);\n const selected=draft.rows[i],variant=selected.variant===0?1:0;\n const rows=draft.rows.map((row,index)=>index!==i?row:propose({narration:row.narration,durationMs:row.durationMs,estimatedSpeechMs:row.estimatedSpeechMs},i,draft.rows.length,input,available,variant));\n validateCreatorShape(input,rows);\n return seal({...body as unknown as DraftBody,rows},ctx.organizationId,ctx.userId,secret);\n}\n",
    "reviewed": " const i=draft.rows.findIndex(row=>row.sceneRef===r.sceneRef);\n if(i<0)return refuse(\"Unknown scene reference\",409);\n const selected=draft.rows[i],variant=selected.variant===0?1:0;\n const completeSource=completeDirectionSourceRows(input.script,draft.rows,atomizeNarration(input.script));\n const rows=draft.rows.map((row,index)=>index!==i?row:propose({narration:row.narration,durationMs:row.durationMs,estimatedSpeechMs:row.estimatedSpeechMs},i,draft.rows.length,input,available,variant,completeSource[i]));\n validateCreatorShape(input,rows);\n return seal({...body as unknown as DraftBody,rows,warnings:directionWarnings(input,rows,completeSource)},ctx.organizationId,ctx.userId,secret);\n}\n"
  }
];
export function verifySL02DHeadlineDirectionLineage(current:string,helper:string,expected:string){
 assert.equal(expected,"d24f1ff8bff618ca676019f053ec2bb94612b27c9d25ab38b71516d31bcf8dea","Unexpected frozen direction source");
 assert.equal(sha(current),"25932be5e1e7137de7554e56cc5edf98403c17b9f40a76f0c2609fb22d2eb568","Unreviewed headline direction source");
 assert.equal(blob(current),"aedb34cf2f2e4faaeed1c588e361e8635622b778","Reviewed direction source Git blob changed");
 assert.equal(sha(helper),"e17629de9522af102c0e4cb0827794b05444ea93561c357a0c69cd64bc0743e0","Unreviewed headline helper");
 assert.equal(blob(helper),"ceb87b2d2ab23e67caa84e4d22644f5b5b28f5c0","Reviewed headline helper Git blob changed");
 const prior=reverseExact(current,headlineDirectionChanges);
 assert.equal(sha(prior),expected,"Direction must reverse to exact frozen SHA");
 assert.equal(blob(prior),"247d2dd6561ea9cbc6ceb1d25b880f7cc12c386f","Direction must reverse to exact frozen Git blob");
 return {originalSha256:expected,currentSha256:sha(current),currentGitBlob:blob(current),helperSha256:sha(helper)};
}
