/**
 * Parses AI streaming responses that contain multiple fenced code blocks
 * with file paths. Supports both complete and partial (mid-stream) responses.
 *
 * Expected format from AI:
 *   ```tsx:App.tsx
 *   ... code ...
 *   ```
 *
 *   ```css:styles.css
 *   ... code ...
 *   ```
 */

interface ParsedFiles {
  files: Record<string, string>;
  /** True if the last code block is still being streamed (no closing ```) */
  isPartial: boolean;
}

/**
 * Regex to match completed code blocks with filename annotations.
 * Format: ```lang:filepath\n...code...\n```
 */
const COMPLETE_BLOCK_RE =
  /```(?:[a-z]+):([^\n]+)\n([\s\S]*?)```/g;

/**
 * Regex to match the start of an incomplete (still-streaming) code block.
 * This is the last block that hasn't been closed yet.
 */
const PARTIAL_BLOCK_RE =
  /```(?:[a-z]+):([^\n]+)\n([\s\S]*)$/;

/**
 * Parses the full AI response content (or partial streaming content)
 * and extracts a map of { filepath: code } from fenced code blocks.
 */
export function parseFiles(content: string): ParsedFiles {
  const files: Record<string, string> = {};
  let isPartial = false;

  // 1. Extract all completed code blocks
  let match: RegExpExecArray | null;
  const re = new RegExp(COMPLETE_BLOCK_RE.source, "g");
  while ((match = re.exec(content)) !== null) {
    const filepath = normalizePath(match[1].trim());
    const code = match[2];
    files[filepath] = code;
  }

  // 2. Check for a trailing incomplete block (still being streamed)
  // Remove all complete blocks first to avoid false matches
  const withoutComplete = content.replace(
    new RegExp(COMPLETE_BLOCK_RE.source, "g"),
    ""
  );
  const partialMatch = withoutComplete.match(PARTIAL_BLOCK_RE);
  if (partialMatch) {
    const filepath = normalizePath(partialMatch[1].trim());
    const code = partialMatch[2];
    files[filepath] = code;
    isPartial = true;
  }

  return { files, isPartial };
}

/**
 * Returns only fully-closed code blocks (no partial/streaming file).
 * Safe to feed to Sandpack mid-stream without syntax errors.
 */
export function getCompleteFiles(content: string): Record<string, string> {
  const files: Record<string, string> = {};
  const re = new RegExp(COMPLETE_BLOCK_RE.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    const filepath = normalizePath(match[1].trim());
    files[filepath] = match[2];
  }
  return files;
}

/** Ensures path starts with / and lives under a reasonable location */
function normalizePath(path: string): string {
  // Strip leading ./ or src/ prefix — Sandpack uses flat /filename paths
  let normalized = path.replace(/^\.\//, "").replace(/^src\//, "/");
  if (!normalized.startsWith("/")) {
    normalized = `/${normalized}`;
  }
  return normalized;
}
