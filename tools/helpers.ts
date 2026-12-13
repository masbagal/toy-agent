import { basename, sep } from "node:path";
import { ROOT } from "../root";

function isInsideRoot(p: string) {
  return p === ROOT || p.startsWith(ROOT + sep);
}
export function checkProperFile(resolvedPath: string) {
  if (
    !isInsideRoot(resolvedPath) ||
    basename(resolvedPath).startsWith(".env")
  ) {
    return {
      error: "access denied: path is outside the project or secret",
    };
  }
}
