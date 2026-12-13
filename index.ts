import { $ } from "bun";
import { realpath } from "node:fs/promises";
import { basename, relative, resolve, sep } from "node:path";
import { ripgrep } from "ripgrep";

console.log("Hello via Bun!");

const MAX_ITERATION = 5;
const ROOT = await realpath(import.meta.dir);
const READ_FILE_PAGE_CHAR_LIMIT = 20_000;

function isInsideRoot(p: string) {
  return p === ROOT || p.startsWith(ROOT + sep);
}

function checkProperFile(resolvedPath: string) {
  if (
    !isInsideRoot(resolvedPath) ||
    basename(resolvedPath).startsWith(".env")
  ) {
    return {
      error: "access denied: path is outside the project or secret",
    };
  }
}

const GREP_MAX_CONTEXT = 5;
const FIND_FILE_MAX_RESULTS = 100;
const GREP_MAX_MATCHES_PER_FILE = 50;

type ToolName =
  | "getWeather"
  | "doNothing"
  | "readFile"
  | "findFile"
  | "grep"
  | "shell";

type Messages =
  | {
      role: "user";
      content: string;
    }
  | {
      role: "system";
      content: string;
    }
  | { role: "tool"; tool_call_id: string; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: {
        id: string;
        function: { name: string; arguments: string };
      }[];
    };

const tools: Record<
  ToolName,
  { caller: Function; schema: object; needsApproval?: boolean }
> = {
  getWeather: {
    caller({ city }: { city: string }) {
      if (["Jakarta", "Tokyo"].includes(city)) {
        return {
          city,
          tempC: 31,
          condition: city === "Tokyo" ? "starting to snow" : "sunny as hell",
        };
      } else {
        return { error: "city not found" };
      }
    },
    schema: {
      type: "function",
      function: {
        description: "Get the current weather for a location",
        name: "getWeather",
        parameters: {
          type: "object",
          properties: {
            city: {
              description: "City name",
              type: "string",
            },
          },
          required: ["city"],
        },
      },
    },
  },
  grep: {
    async caller({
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
    }) {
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
        args.push(
          `--context=${Math.min(Math.floor(context), GREP_MAX_CONTEXT)}`,
        );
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
    },
    schema: {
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
    },
  },
  shell: {
    async caller({ shellCommand }: { shellCommand: string }) {
      const process = Bun.spawn(["bash", "-c", shellCommand], {
        cwd: ROOT,
        stdin: "pipe",
        stdout: "pipe",
      });
      await process.exited;

      if (process.exitCode === 0)
        return {
          error: "shell command returned an error",
          detail: await process.stdout.text(),
        };

      return { result: await process.stdout.text() };
    },
    schema: {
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
          required: ["filename"],
        },
      },
    },
  },
  findFile: {
    async caller({ filename }: { filename: string }) {
      const args = [
        "--color=never",
        `--max-results=${FIND_FILE_MAX_RESULTS}`,
        // "--" ends the flags, so a filename like "--exec=rm" is a pattern, not a command
        "--",
        filename,
      ];
      // .cwd(ROOT): search the project even if the agent was started from another folder
      // .nothrow(): a bad regex should come back to the model as an error, not throw
      const out = await $`fd ${args}`.cwd(ROOT).quiet().nothrow();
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
    },
    schema: {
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
    },
  },
  readFile: {
    needsApproval: true,
    async caller({ path, page = 0 }: { path: string; page: number }) {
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
    },
    schema: {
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
    },
  },
  doNothing: {
    caller: () => {},
    schema: {
      type: "function",
      function: {
        name: "doNothing",
        description: "Never call this, defined just to try to write other tool",
        parameters: { type: "object", properties: {} },
      },
    },
  },
};

const messages: Messages[] = [
  {
    role: "system",
    content: `You are a helpful agent, but with some limitation. You only have ${MAX_ITERATION} iteration to solve the task`,
  },
  { role: "user", content: Bun.argv[2] || "" },
];

type ToolCall = {
  id: string;
  function: { name: string; arguments: string };
};

type ChatResponse = {
  choices: {
    finish_reason: string;
    message: Extract<Messages, { role: "assistant" }>;
  }[];
};

async function callModel(
  messages: Messages[],
  { toolsEnabled }: { toolsEnabled: boolean },
): Promise<ChatResponse> {
  const response = await fetch(
    "https://openrouter.ai/api/v1/chat/completions",
    {
      method: "post",
      headers: {
        Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "deepseek/deepseek-v4.1-flash",
        messages,
        max_tokens: 2000,
        tools: toolsEnabled
          ? Object.values(tools).map((tool) => tool.schema)
          : [],
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`API ${response.status}: ${await response.text()}`);
  }

  const result = (await response.json()) as ChatResponse;
  if (!result.choices?.[0]) {
    throw new Error(`API returned no choices: ${JSON.stringify(result)}`);
  }
  return result;
}

async function runTool(toolCall: ToolCall): Promise<Messages> {
  const { name, arguments: rawArgs } = toolCall.function;
  const reply = (payload: unknown): Messages => ({
    role: "tool",
    tool_call_id: toolCall.id,
    content: JSON.stringify(payload),
  });

  if (!Object.hasOwn(tools, name)) {
    return reply({
      error: `Unknown tool "${name}". Available: ${Object.keys(tools).join(", ")}`,
    });
  }

  let args: unknown;
  try {
    args = JSON.parse(rawArgs);
  } catch {
    return reply({ error: `Arguments were not valid JSON: ${rawArgs}` });
  }

  const tool = tools[name as ToolName];

  if (tool.needsApproval) {
    const answer = prompt(`Allow ${name}(${JSON.stringify(args)})? [y/N]`);
    if (answer?.trim().toLowerCase() !== "y") {
      return reply({ error: "The user denied this tool call." });
    }
  }

  try {
    return reply(await tool.caller(args));
  } catch (e) {
    return reply({ error: `Tool "${name}" failed: ${(e as Error).message}` });
  }
}

try {
  for (let iteration = 0; ; iteration++) {
    if (iteration >= MAX_ITERATION) {
      console.log("Max iteration reached");
      break;
    }

    if (iteration === MAX_ITERATION - 1) {
      messages.push({
        role: "user",
        content: "You're out of tool calls, answer now with what you have",
      });
    }

    const { choices } = await callModel(messages, {
      toolsEnabled: iteration < MAX_ITERATION - 1,
    });
    const choice = choices[0]!;

    messages.push(choice.message);

    console.info(choice.message);

    if (choice.finish_reason !== "tool_calls") {
      if (choice.finish_reason !== "stop") {
        console.warn(`Stopped early: finish_reason=${choice.finish_reason}`);
      }
      console.log(choice.message.content);
      break;
    }

    for (const toolCall of choice.message.tool_calls ?? []) {
      messages.push(await runTool(toolCall));
    }
  }
} catch (e) {
  console.error("Agent stopped:", e);
  process.exit(1);
}
