import { basename, relative, resolve, sep } from "node:path";
import { realpath } from "node:fs/promises";
import { ROOT } from "../root";
import { checkProperFile } from "./helpers";
import { ripgrep } from "ripgrep";

const GREP_MAX_CONTEXT = 5;
const GREP_MAX_MATCHES_PER_FILE = 50;
const READ_FILE_PAGE_CHAR_LIMIT = 20_000;

export const grep = async ({
  pattern,
  path = ".",
  glob,
  ignoreCase,
  context,
  filesOnly,
}: {
  pattern: string;
  path?: string;
  glob?: string;
  ignoreCase?: boolean;
  context?: number;
  filesOnly?: boolean;
}) => {
  const resolved = resolve(ROOT, path);
  const denied = checkProperFile(resolved);
  if (denied) return denied;

  let real: string;
  try {
    real = await realpath(resolved);
  } catch {
    return { error: "path doesn't exist" };
  }
  const deniedReal = checkProperFile(real);
  if (deniedReal) return deniedReal;

  const args = [
    "--line-number",
    "--color=never",
    `--max-count=${GREP_MAX_MATCHES_PER_FILE}`,
    "--max-columns=300", // minified files have 100k-char lines
  ];
  if (ignoreCase) args.push("--ignore-case");
  if (filesOnly) args.push("--files-with-matches");
  if (context && context > 0) {
    args.push(`--context=${Math.min(Math.floor(context), GREP_MAX_CONTEXT)}`);
  }
  if (glob) args.push(`--glob=${glob}`);
  args.push("--", pattern, relative(ROOT, resolved) || ".");

  const { code, stdout, stderr } = await ripgrep(args, {
    buffer: true,
    preopens: { ".": ROOT },
  });
  if (code === 1) return { matches: "no matches" };
  if (code !== 0) return { error: stderr.trim() };

  const truncated = stdout.length > READ_FILE_PAGE_CHAR_LIMIT;
  return {
    matches: stdout.slice(0, READ_FILE_PAGE_CHAR_LIMIT),
    ...(truncated && {
      note: "output truncated: narrow the search with path, glob or a more specific pattern",
    }),
  };
};

export const schema = {
  type: "function",
  function: {
    description:
      "Search file contents in the project with ripgrep. Returns matching lines as `path:line:text`. Respects .gitignore and skips hidden files. Start with filesOnly to see where something appears, then search one file with context.",
    name: "grep",
    parameters: {
      type: "object",
      properties: {
        pattern: {
          description:
            "Rust regex to search for, e.g. `fn \\w+` or `TODO|FIXME`. Escape regex characters such as ( . [ to match them literally.",
          type: "string",
        },
        path: {
          description:
            "File or directory to search, relative to the project root. Defaults to the whole project.",
          type: "string",
        },
        glob: {
          description:
            "Only search files matching this glob, e.g. `*.ts` or `src/**`. Prefix with ! to exclude, e.g. `!*.test.ts`.",
          type: "string",
        },
        ignoreCase: {
          description: "Match without regard to upper or lower case.",
          type: "boolean",
        },
        context: {
          description: `Lines to show before and after each match, at most ${GREP_MAX_CONTEXT}.`,
          type: "number",
        },
        filesOnly: {
          description:
            "Return only the names of files that match, not the matching lines.",
          type: "boolean",
        },
      },
      required: ["pattern"],
    },
  },
};
