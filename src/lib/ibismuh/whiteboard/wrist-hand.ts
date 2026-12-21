import { PHOTO_HAND_RASTER as photo } from "./photo-hand-raster";

// Cut across the wrist before the cuff in the source photograph. The polygon
// uses the raster's own coordinates and mirrors with the grip. Inline clipping
// avoids duplicate fragment IDs across the six pose groups and editor panes.
export const WRIST_CLIP = "polygon(0px 0px, 600px 0px, 600px 286px, 427px 375px, 0px 375px)";

export function handPoseSvgFor(toolHand: { tags: readonly string[]; id: string }, assetSvg: string): string {
  if (!toolHand.tags.includes("photo")) return assetSvg;
  const scale = photo.localPerPx * (toolHand.id.endsWith("-l") ? -1 : 1);
  return `<g data-wrist="true" transform="translate(70 150) scale(${scale} ${photo.localPerPx}) translate(${-photo.nibPx.x} ${-photo.nibPx.y})">
    <image href="data:image/png;base64,${photo.pngBase64}" width="${photo.pxW}" height="${photo.pxH}" style="clip-path:${WRIST_CLIP}"/>
  </g>`;
}
