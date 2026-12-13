import { realpath } from "node:fs/promises";

// Single source of truth for the project root, kept in its own module so that
// both index.ts and the tools can import it without creating a circular import.
export const ROOT = await realpath(import.meta.dir);
