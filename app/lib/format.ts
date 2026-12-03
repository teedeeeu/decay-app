// Helpers safe to use in browser code.
export function numericId(gid: string) {
  return gid.split("/").pop();
}
