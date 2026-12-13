import { editFile, schema as editFileSchema } from "./edit";
import { findFile, schema as findFileSchema } from "./findFile";
import { grep, schema as grepSchema } from "./grep";
import { readFile, schema as readFileSchema } from "./readFile";
import { shellCommand, schema as shellCommandSchema } from "./shell";
import { writeFile, schema as writeFileSchema } from "./writeFile";

export type Tool = {
  caller: Function;
  schema: object;
  needsApproval?: boolean;
};

export const tools: Record<string, Tool> = {
  grep: {
    caller: grep,
    schema: grepSchema,
  },
  findFile: {
    caller: findFile,
    schema: findFileSchema,
  },
  readFile: {
    caller: readFile,
    schema: readFileSchema,
    // needsApproval: true,
  },
  shell: {
    caller: shellCommand,
    schema: shellCommandSchema,
  },
  edit: {
    caller: editFile,
    schema: editFileSchema,
    // needsApproval: true,
  },
  writeFile: {
    caller: writeFile,
    schema: writeFileSchema,
    // needsApproval: true,
  },
};
