/** Short unique ids for layers/assets/jobs (URL-safe, filesystem-safe). */
export function newId(prefix: string): string {
  const bytes =
    typeof crypto !== "undefined" && "getRandomValues" in crypto
      ? crypto.getRandomValues(new Uint8Array(9))
      : new Uint8Array(9).map(() => Math.floor(Math.random() * 256));
  let hex = "";
  for (const b of bytes) hex += b.toString(16).padStart(2, "0");
  return `${prefix}_${Date.now().toString(36)}${hex}`;
}

const SAFE_ID = /^[a-z0-9_.-]+$/i;

/** Guard for ids that end up in filesystem paths — rejects traversal. */
export function isSafeId(id: string): boolean {
  return id.length > 0 && id.length <= 128 && SAFE_ID.test(id) && !id.includes("..");
}
