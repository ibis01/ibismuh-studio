/** Exact frozen SL02D/SL02E historical lineage; no schema ignore or receipt reset.
 * Original schema Git blob pinned from accepted main cca8210d; only the exact
 * additive SL02J table/backrelation can be reversed to that frozen schema. */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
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
export function verifySL02JSchemaLineage(current:string,expected:string){
 const originalSha256="e2ae02e2ea29f6a531c30ee43aa0f993894ffb7f33d178242298ce0e711caeeb",originalGitBlob="c62d5f57ecaf9ca36f5e5aeca8883d07b9b24007",currentSha256=sha(current),currentGitBlob=blob(current);
 assert.equal(expected,originalSha256,"Unexpected frozen schema lineage");
 const sl02jSha256="cb02af9638308e9d10a8951b85b954a5f3bb7e0ee31b18a7d9ffb3e69cb482d9",sl02jGitBlob="7220238720595e40ca6ce5dd4ea87b8443b31b2f",sl02j3Sha256="c20c8fbfd961d14e3db506f5f089effdf071b6661ab37ab3fdddc1dddb41dd56",sl02j3GitBlob="d024fee29645338cd0aa781116b4db1c036e9d20";
 let sl02j=current,kind:"SL02J-additive-only"|"SL02J3-additive-only"="SL02J-additive-only";
 if(currentSha256===sl02j3Sha256){
  assert.equal(currentGitBlob,sl02j3GitBlob,"Reviewed J3 SQLite schema blob changed");
  assert.ok(schemaJ3Changes.every(c=>c.original===""&&c.reviewed.length>0),"Non-additive J3 schema lineage");
  sl02j=reverseExact(current,schemaJ3Changes);
  kind="SL02J3-additive-only";
 }
 assert.equal(sha(sl02j),sl02jSha256,"Unreviewed current SQLite schema change");
 assert.equal(blob(sl02j),sl02jGitBlob,"Reviewed SQLite schema blob changed");
 assert.ok(schemaChanges.every(c=>c.original===""&&c.reviewed.length>0),"Non-additive schema lineage");
 const original=reverseExact(sl02j,schemaChanges);
 assert.equal(sha(original),originalSha256,"Reverse additive schema does not reproduce frozen SHA");
 assert.equal(blob(original),originalGitBlob,"Reverse additive schema does not reproduce pinned Git blob");
 return {originalSha256,originalGitBlob,currentSha256,currentGitBlob,kind,intermediateSha256:sl02jSha256,intermediateGitBlob:sl02jGitBlob};
}
export function verifySL02EProjectionLineage(current:string){
 const original=reverseExact(current,projectionChanges),originalSha256=sha(original),originalGitBlob=blob(original);
 assert.equal(originalSha256,"e17c97f153fbf9d352a9d0d27cab685088b9feb09a17f34e0847a3c5d31cd692","Projection changed beyond reviewed lineage guard");
 assert.equal(originalGitBlob,"9bd619f05e50858332d3a454ef0ceac0ed607d0b","Historical projection Git blob changed");
 return {originalSha256,originalGitBlob,currentSha256:sha(current),currentGitBlob:blob(current)};
}
