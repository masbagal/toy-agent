import { ROOT } from "../root";

const FIND_FILE_MAX_RESULTS = 100;

export const findFile = async ({ filename }: { filename: string }) => {
  const args = [
    "--color=never",
    `--max-results=${FIND_FILE_MAX_RESULTS}`,
    // "--" ends the flags, so a filename like "--exec=rm" is a pattern, not a command
    "--",
    filename,
  ];
  // .cwd(ROOT): search the project even if the agent was started from another folder
  // .nothrow(): a bad regex should come back to the model as an error, not throw
  const out = await Bun.$`fd ${args}`.cwd(ROOT).quiet().nothrow();
  if (out.exitCode !== 0) return { error: out.stderr.toString().trim() };

  const files = out.stdout.toString().trim();
  if (!files) return { files: "no files found" };

  const lines = files.split("\n");
  return {
    files,
    ...(lines.length >= FIND_FILE_MAX_RESULTS && {
      note: `showing the first ${FIND_FILE_MAX_RESULTS} results: use a more specific pattern`,
    }),
  };
};

export const schema = {
  type: "function",
  function: {
    description:
      "Find files in the project by name. Returns matching paths, one per line. Respects .gitignore and skips hidden files.",
    name: "findFile",
    parameters: {
      type: "object",
      properties: {
        filename: {
          description:
            "Regex matched against the file name, e.g. `index` or `\\.test\\.ts$`. Escape . to match a literal dot.",
          type: "string",
        },
      },
      required: ["filename"],
    },
  },
};
