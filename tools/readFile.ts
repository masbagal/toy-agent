import { resolve } from "node:path";
import { realpath } from "node:fs/promises";
import { checkProperFile } from "./helpers";
import { ROOT } from "../root";

const READ_FILE_PAGE_CHAR_LIMIT = 20_000;

export const readFile = async ({
  path,
  page = 0,
}: {
  path: string;
  page: number;
}) => {
  const resolved = resolve(ROOT, path);

  const denied = checkProperFile(resolved);
  if (denied) return denied;

  const file = Bun.file(resolved);
  if (!(await file.exists())) return { error: "file doesn't exist" };

  // there's a chance that user can disguise .env file with symlink??? WTF
  const deniedReal = checkProperFile(await realpath(resolved));
  if (deniedReal) return deniedReal;

  const fileText = await file.text();
  const totalPages = Math.ceil(fileText.length / READ_FILE_PAGE_CHAR_LIMIT);
  const pageText = fileText.slice(
    page * READ_FILE_PAGE_CHAR_LIMIT,
    (page + 1) * READ_FILE_PAGE_CHAR_LIMIT,
  );

  return {
    page,
    pageText,
    totalPages,
  };
};

export const schema = {
  type: "function",
  function: {
    description:
      "Get the file content based on given path, chunked per page for better reading, each page contains 20,000 character",
    name: "readFile",
    parameters: {
      type: "object",
      properties: {
        path: {
          description: "path to the file",
          type: "string",
        },
        page: {
          description: "current page to be read of the file",
          type: "number",
        },
      },
      required: ["path"],
    },
  },
};
