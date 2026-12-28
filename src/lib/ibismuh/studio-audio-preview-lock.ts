// Shared per-process CPU cap for explicit full-mix audio audition across
// native music and ambience. No calls while merely viewing editor controls.
const active = new Set<string>();
export function acquireStudioAudioPreview(organizationId:string): boolean {
  if(active.has(organizationId)||active.size>=2)return false;
  active.add(organizationId);
  return true;
}
export function releaseStudioAudioPreview(organizationId:string): void {
  active.delete(organizationId);
}
