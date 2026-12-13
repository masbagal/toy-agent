// NOTE: this write tool file is created by the agent writing the tool itself
// for testing purpose that the agentic loop works

import { dirname, resolve } from "node:path";
import { realpath, stat } from "node:fs/promises";
import { ROOT } from "../root";
import { checkProperFile } from "./helpers";

async function exists(p: string) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

export const writeFile = async ({
  path,
  content,
}: {
  path: string;
  content: string;
}) => {
  const resolved = resolve(ROOT, path);

  const denied = checkProperFile(resolved);
  if (denied) return denied;

  // Walk up to the nearest existing ancestor so we can verify it is not a
  // symlink escaping the project root (or a disguised .env) before writing.
  let ancestor = resolved;
  while (!(await exists(ancestor))) {
    const parent = dirname(ancestor);
    if (parent === ancestor) break;
    ancestor = parent;
  }

  const deniedReal = checkProperFile(await realpath(ancestor));
  if (deniedReal) return deniedReal;

  try {
    // Bun.write creates any missing parent directories for us.
    await Bun.write(resolved, content);
  } catch (e) {
    return { error: "error in writing the file", e };
  }

  return { message: "success in writing the file" };
};

export const schema = {
  type: "function",
  function: {
    description:
      "Create a new file or overwrite an existing file with the given content at the specified path, creating parent directories if needed",
    name: "writeFile",
    parameters: {
      type: "object",
      properties: {
        path: {
          description: "path to the file",
          type: "string",
        },
        content: {
          description: "The content to write to the file",
          type: "string",
        },
      },
      required: ["path", "content"],
    },
  },
};
