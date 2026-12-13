import { ROOT } from "../root";

export const shellCommand = async ({
  shellCommand,
}: {
  shellCommand: string;
}) => {
  const process = Bun.spawn(["bash", "-c", shellCommand], {
    cwd: ROOT,
    stdin: "pipe",
    stdout: "pipe",
  });
  await process.exited;

  if (process.exitCode !== 0)
    return {
      error: "shell command returned an error",
      detail: await process.stdout.text(),
    };

  return { result: await process.stdout.text() };
};

export const schema = {
  type: "function",
  function: {
    description:
      "Run a shell command to do various things like git operation or run the available script in the package",
    name: "shell",
    parameters: {
      type: "object",
      properties: {
        shellCommand: {
          type: "string",
        },
      },
      required: ["shellCommand"],
    },
  },
};
