import { buildHouseFixtures } from "./wb03a-house-fixture.mts";
import { certifyRegisteredInk } from "../src/lib/ibismuh/whiteboard/registered-ink-certify";

const fx = buildHouseFixtures();
const t0 = Date.now();
const cert = await certifyRegisteredInk(fx.registeredInkObject, fx.artworkSvg);
console.log(`probe wall: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log("OK:", cert.ok, "failures:", cert.failures);
const r = cert.receipt;
console.log(`ink: ${r.totalInkPixels}px reachable: ${r.totalReachablePixels} (${((r.totalReachablePixels / r.totalInkPixels) * 100).toFixed(2)}%) essential: ${(r.essentialCoverage * 100).toFixed(2)}% minObj: ${(r.objectCoverageMin * 100).toFixed(2)}% unreachable: ${r.totalUnreachablePixels} (${(r.unreachableInkRatio * 100).toFixed(3)}%) regErr: ${r.registrationError}`);
for (const o of r.objects) {
  console.log(`  ${o.objectId.padEnd(10)} ess=${o.essential ? "Y" : "n"} ink=${String(o.inkPixels).padStart(7)} cov=${(o.coverage * 100).toFixed(2)}% cross=${o.crossObjectReach} shown=${o.shownCrossObjectReveal} outside=${o.outsideAuthorization} unreach=${o.unreachablePixels} regions=${o.unreachableRegions.length}`);
}
