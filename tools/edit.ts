import { resolve } from "node:path";
import { realpath } from "node:fs/promises";
import { ROOT } from "../root";
import { checkProperFile } from "./helpers";

export const editFile = async ({
  path,
  oldText,
  newText,
}: {
  path: string;
  oldText: string;
  newText: string;
}) => {
  const resolved = resolve(ROOT, path);

  const denied = checkProperFile(resolved);
  if (denied) return denied;

  const file = Bun.file(resolved);
  if (!(await file.exists()))
    return {
      error:
        "file doesn't exist. check again whether the file exists before or being modified by another session",
    };

  // there's a chance that user can disguise .env file with symlink???
  const deniedReal = checkProperFile(await realpath(resolved));
  if (deniedReal) return deniedReal;

  let fileText = await file.text();

  const matches = fileText.split(oldText).length - 1;

  if (matches === 0)
    return {
      error:
        "the text to be replaced is not found. re-read the file and match exact whitespace if needed",
    };
  if (matches > 1)
    return {
      error:
        "found multiple match for the replaced text, include more surrounding lines to make it unique",
    };

  fileText = fileText.replace(oldText, () => newText);

  try {
    await Bun.write(resolved, fileText);
  } catch (e) {
    return { error: "error in editing the file", e };
  }

  return { message: "success in editing the file" };
};

export const schema = {
  type: "function",
  function: {
    description: "Edit existing file's text based on specified path",
    name: "edit",
    parameters: {
      type: "object",
      properties: {
        path: {
          description: "path to the file",
          type: "string",
        },
        oldText: {
          description:
            "The current block of text existing in the file to be replaced",
          type: "string",
        },
        newText: {
          description:
            "A new block of text to replace the matched text find in file",
          type: "string",
        },
      },
      required: ["path"],
    },
  },
};
