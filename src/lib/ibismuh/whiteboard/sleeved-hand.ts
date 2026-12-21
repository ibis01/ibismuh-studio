import { PHOTO_HAND_RASTER as photo } from "./photo-hand-raster";

// Work in the original photograph's pixel coordinates. Crop the tiled
// extension inside the cuff. The sleeve continues past the longest canvas
// diagonal even at the standard reduced hand scale. No shared SVG ids:
// the preview and exporter each stamp this group into six pose slots.
export function handPoseSvgFor(
  toolHand: { tags: readonly string[]; id: string },
  assetSvg: string,
): string {
  if (!toolHand.tags.includes("photo")) return assetSvg;
  const scale = photo.localPerPx * (toolHand.id.endsWith("-l") ? -1 : 1);
  return `<g data-sleeve="true" transform="translate(70 150) scale(${scale} ${photo.localPerPx}) translate(${-photo.nibPx.x} ${-photo.nibPx.y})">
    <svg width="631" height="431" overflow="hidden">
      <image href="data:image/png;base64,${photo.pngBase64}" width="${photo.pxW}" height="${photo.pxH}"/>
    </svg>
    <path fill="#314b65" d="M481 411 Q567 353 638 338 C769 480 814 805 865 1160 L1370 4800 H958 L610 1180 Q570 603 481 411Z"/>
    <path fill="#233b55" d="M494 425 Q581 566 654 731 L604 665 L730 1180 L1130 4800 H958 L610 1180 Q570 603 494 425Z"/>
    <path fill="#456380" d="M617 414 Q721 512 764 758 Q688 544 581 481Z"/>
    <path fill="#e2e9ef" d="M465 400 Q541 344 632 311 L669 369 Q580 407 498 464Z"/>
    <path fill="#b3c3ce" d="M494 456 Q572 398 663 360 L669 369 Q580 407 498 464Z"/>
    <circle cx="530" cy="412" r="9" fill="#8196a6"/>
  </g>`;
}
