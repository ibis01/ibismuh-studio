import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {restoreAuthMembershipPredecessor,verifySL02DAuthFixtureLineage,verifySL02DHeadlineDirectionLineage,restoreLntB3aPredecessor,verifySL02JSchemaLineage,verifySL02EProjectionLineage,verifySL02J5LockLineage,verifySL02DV8SourceLineage} from "./lib/sl02e-frozen-schema-lineage";
import {reverseReviewedDependency206Lock,PRE_DEP206_J5_SHA256,SL02_DEP206_SHA256} from "./lib/sl02e-dependency-lineage-206";
const schema=readFileSync("prisma/schema.sqlite.prisma","utf8"),projection=readFileSync("scripts/sl02e-tuning-projection.mts","utf8");
const original="e2ae02e2ea29f6a531c30ee43aa0f993894ffb7f33d178242298ce0e711caeeb";
assert.equal(verifySL02JSchemaLineage(schema,original).originalSha256,original);
assert.equal(verifySL02EProjectionLineage(projection).originalSha256,"e17c97f153fbf9d352a9d0d27cab685088b9feb09a17f34e0847a3c5d31cd692");
assert.throws(()=>verifySL02JSchemaLineage(schema,"0".repeat(64)),/Unexpected frozen/);
assert.throws(()=>verifySL02JSchemaLineage(schema+"\nmodel Unreviewed { id String @id }\n",original),/Unreviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("tokenCeiling          Int","tokenCeiling          String"),original),/Unreviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("groqDirectorGrant GroqDirectorGrant?","groqDirectorGrant GroqDirectorGrant"),original),/Unreviewed/);
assert.throws(()=>verifySL02EProjectionLineage(projection+"\n// unreviewed change"),/beyond reviewed/);
assert.throws(()=>verifySL02EProjectionLineage(projection.replace("assert.equal(parityRows,100)","assert.equal(parityRows,99)")),/beyond reviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("currentLegacyNarrationTakeId String?","currentLegacyNarrationTakeId String"),original),/Unreviewed/);
assert.equal(verifySL02JSchemaLineage(schema,original).kind,"AUTH-MEMBERSHIP-additive-only");
assert.equal(verifySL02JSchemaLineage(restoreAuthMembershipPredecessor(schema,false),original).kind,"LNT-B3A-additive-only");
const draftSchema=restoreLntB3aPredecessor(schema,false);
assert.equal(verifySL02JSchemaLineage(draftSchema,original).kind,"PERSONAL-DRAFT-additive-only");
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("reservedBytes     BigInt","reservedBytes     Int"),original),/Unreviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace('map: "LegacyNarrationAdmission_scope_key"','map: "Unreviewed_scope_key"'),original),/Unreviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("revisionToken String?","revisionToken String"),original),/Unreviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("authoritySignature    String?","authoritySignature    String"),original),/Unreviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("nativeJobPayloadDigest String?","nativeJobPayloadDigest String"),original),/Unreviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("payloadJson     String?","payloadJson     String"),original),/Unreviewed/);
const lock=readFileSync("package-lock.json","utf8"),lockSha="5660c73b7dc76db464fb0123834d9baacee3f35fdf25e1c2c6eef58af9b14620";
const lineage=verifySL02J5LockLineage(lock,lockSha);
assert.equal(lineage.kind,"SL02J5-dependabot-206-reversible");
assert.equal(lineage.currentSha256,SL02_DEP206_SHA256);
const j5=reverseReviewedDependency206Lock(lock);
const oldLineage=verifySL02J5LockLineage(j5,lockSha);
assert.equal(oldLineage.kind,"SL02J5-official-sdk-only");
assert.equal(oldLineage.currentSha256,PRE_DEP206_J5_SHA256);
// The original byte-exact J5-to-historical reversal remains the same.
assert.equal(oldLineage.originalSha256,lockSha);
assert.throws(()=>reverseReviewedDependency206Lock(j5),/Unreviewed/);
assert.throws(()=>verifySL02J5LockLineage(lock.replace('"three": "^0.188.0"','"three": "^0.188.1"'),lockSha),/Unreviewed/);
assert.throws(()=>verifySL02J5LockLineage(lock.replace('"license": "MIT"','"license": "Unreviewed"'),lockSha),/Unreviewed/);
assert.throws(()=>verifySL02J5LockLineage(lock,"0".repeat(64)),/Unexpected frozen/);
assert.throws(()=>verifySL02J5LockLineage(lock.replace('"groq-sdk": "1.6.0"','"groq-sdk": "1.6.1"'),lockSha),/Unreviewed/);
assert.throws(()=>verifySL02J5LockLineage(lock+"\n",lockSha),/Unreviewed/);
console.log("SL02E frozen lineage PASS: exact reversible LNT-B3a/private-draft/LNT-A schema, projection, J5 SDK and #206 lock ancestry; all original and dependency tamper refusals retained");

// Reviewed V11 -> V10 -> V9 -> V8 source ancestry, not a path exemption. Tampering with either
// current file, its expected original SHA, or a different source must refuse.
for(const pinned of [{"path":"src/lib/ibismuh/authored-slides-source.ts","sha256":"64deac472d075163d25c6f38e019de6d432640d08a8759ed28d1d5d515932d39"},{"path":"src/lib/ibismuh/authored-slide-assets.ts","sha256":"032db20eee418a5fd4356a0fc412db8e6e8ba4042f9d0413b96a0af8f29ae0d4"}] as const){
 const current=readFileSync(pinned.path,"utf8");
 assert.equal(verifySL02DV8SourceLineage(pinned.path,current,pinned.sha256).kind,pinned.path==="src/lib/ibismuh/authored-slides-source.ts"?"V11-cinema-caption-reversible":"V11-photo-signal-reversible");
 if(pinned.path==="src/lib/ibismuh/authored-slides-source.ts"){
  const alteredStyle=current.replace("Unknown authored caption appearance","Allow unreviewed style");
  assert.notEqual(alteredStyle,current);
  assert.throws(()=>verifySL02DV8SourceLineage(pinned.path,alteredStyle,pinned.sha256),/Unreviewed V8 source change/);
  const alteredRole=current.replace("!isLandscapePhotoSignalRole(r.presentation)","false");
  assert.notEqual(alteredRole,current);
  assert.throws(()=>verifySL02DV8SourceLineage(pinned.path,alteredRole,pinned.sha256),/Unreviewed V8 source change/);
  const altered=current.replace("Unknown authored duration profile","Allow unreviewed duration");
  assert.notEqual(altered,current);
  assert.throws(()=>verifySL02DV8SourceLineage(pinned.path,altered,pinned.sha256),/Unreviewed V8 source change/);
 }
 assert.throws(()=>verifySL02DV8SourceLineage(pinned.path,current+"\n// unreviewed",pinned.sha256),/Unreviewed V8 source change/);
 const tampered=current.replace("deck.version!==11","deck.version!==12");
 assert.notEqual(tampered,current,"Expected V11-specific admission guard");
 assert.throws(()=>verifySL02DV8SourceLineage(pinned.path,tampered,pinned.sha256),/Unreviewed V8 source change/);
 assert.throws(()=>verifySL02DV8SourceLineage(pinned.path,current,"0".repeat(64)),/Unexpected frozen V8 source lineage/);
}
assert.throws(()=>verifySL02DV8SourceLineage("src/lib/ibismuh/authored-slide-direction.ts" as never,"","0".repeat(64)),/Unknown V8 source lineage path/);
console.log("SL02E V11 and short-duration lineage PASS: both exact source reversals through V10, V9 and V8; unrelated source and tampering refused");

const baselineFixture=readFileSync("scripts/sl02d-tuning-baseline.mts","utf8"),baselineFixtureSha="30fcad1d969826394ed78922bbbed77ff961b6d09dedd02f3e2b20e8f4feab93";
assert.equal(verifySL02DAuthFixtureLineage(baselineFixture,baselineFixtureSha).originalSha256,baselineFixtureSha);
assert.throws(()=>verifySL02DAuthFixtureLineage(baselineFixture.replace("organizationId:org.id,jti:","jti:"),baselineFixtureSha),/Unreviewed/);
assert.throws(()=>verifySL02JSchemaLineage(schema.replace("membershipId   String?","membershipId   String"),original),/Unreviewed/);

const direction=readFileSync("src/lib/ibismuh/authored-slide-direction.ts","utf8"),headlineHelper=readFileSync("src/lib/ibismuh/authored-slide-direction-headline.ts","utf8");
const directionSha="d24f1ff8bff618ca676019f053ec2bb94612b27c9d25ab38b71516d31bcf8dea";
assert.equal(verifySL02DHeadlineDirectionLineage(direction,headlineHelper,directionSha).originalSha256,directionSha);
assert.throws(()=>verifySL02DHeadlineDirectionLineage(direction+"\n// unreviewed",headlineHelper,directionSha),/Unreviewed headline direction source/);
assert.throws(()=>verifySL02DHeadlineDirectionLineage(direction,headlineHelper+"\n// unreviewed",directionSha),/Unreviewed headline helper/);
assert.throws(()=>verifySL02DHeadlineDirectionLineage(direction,headlineHelper,"0".repeat(64)),/Unexpected frozen/);
console.log("SL02E exact reversible headline lineage PASS; frozen receipt and parser unchanged, helper and direction tampering refused");
