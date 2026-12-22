// Aggregate completed offline ballots without exposing reviewer identities.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { krippendorffAlphaNominal } from "../src/lib/ibismuh/whiteboard/blind-review";

const receipt = JSON.parse(readFileSync(new URL("../docs/baselines/wb-p2b-render-benchmark-a1baf50.json",import.meta.url),"utf8"));
const dimensions = ["Teaching clarity","Drawing order","Visual polish"];
const keys:string[] = [receipt.arms.A.clipKey,receipt.arms.B.clipKey];
const reviewers=new Set<string>();
type Vote={key:string; scores:Record<string,number>; limitations:string};
const ballots=process.argv.slice(2).map(file=>{
  const sheet:{study:string;reviewer:string;votes:Vote[]}=JSON.parse(readFileSync(file,"utf8"));
  assert.equal(sheet.study,"P2B-a1baf50");
  const reviewer=sheet.reviewer.trim().toLowerCase();
  assert.ok(reviewer && !reviewers.has(reviewer),"Missing or repeated reviewer");
  reviewers.add(reviewer);
  assert.equal(sheet.votes.length,2);
  return keys.map(key=>{
    const vote=sheet.votes.find(v=>v.key===key);
    assert.ok(vote && vote.limitations.trim(),"Each clip requires a vote and limitations note");
    return dimensions.map(name=>{
      const n=vote.scores[name];
      assert.ok(Number.isInteger(n) && n>=1 && n<=5,"Expected a 1 to 5 rating");
      return n;
    });
  });
});
assert.ok(reviewers.size>=2,"Collect at least two independent ballots before unblinding");
const rows=dimensions.map((dimension,i)=>{
  const scores=keys.map((_,arm)=>ballots.map(b=>b[arm][i]));
  const [documentOrder,choreography]=scores.map(v=>v.reduce((a,b)=>a+b,0)/v.length);
  const alpha=krippendorffAlphaNominal(scores.map(v=>v.map(String)));
  return {dimension,documentOrder,choreography,alpha};
});
console.log(JSON.stringify({reviewers:reviewers.size,rows,
  note:"Two clips only. Null alpha means undefined agreement. Inspect disagreements and notes before recording a verdict."},null,2));
