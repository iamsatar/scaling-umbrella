"use client";

import { CodeBlock } from "@/components/ai-elements/code-block";
import {
    Conversation,
    ConversationContent,
    ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
    FileTree,
    FileTreeFile,
    FileTreeFolder,
} from "@/components/ai-elements/file-tree";
import {
    Message,
    MessageContent,
    MessageResponse,
} from "@/components/ai-elements/message";
import type { PromptInputMessage } from "@/components/ai-elements/prompt-input";
import {
    PromptInput,
    PromptInputFooter,
    PromptInputSubmit,
    PromptInputTextarea,
} from "@/components/ai-elements/prompt-input";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { Terminal, TerminalContent } from "@/components/ai-elements/terminal";
import { getCompleteFiles, parseFiles } from "@/lib/parse-files";
import {
    BASE_TEMPLATE_FILES,
    mergeTemplateFiles
} from "@/lib/template";
import { cn } from "@/lib/utils";
import {
    SandpackPreview,
    SandpackProvider,
    useErrorMessage,
    useSandpackNavigation,
} from "@codesandbox/sandpack-react";
import JSZip from "jszip";
import {
    AlertCircleIcon,
    CheckIcon,
    ChevronRightIcon,
    Code2Icon,
    CopyIcon,
    DownloadIcon,
    EyeIcon,
    HistoryIcon,
    LoaderIcon,
    MonitorIcon,
    RefreshCwIcon,
    RotateCcwIcon,
    SmartphoneIcon,
    SparklesIcon,
    TabletIcon,
    TerminalSquareIcon,
    Undo2Icon,
} from "lucide-react";
import { nanoid } from "nanoid";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { BundledLanguage } from "shiki";

// ============================================================================
// Sandpack auto-refresh on error
// ============================================================================

function SandpackAutoRefresh() {
  const error = useErrorMessage();
  const { refresh } = useSandpackNavigation();
  const retriesRef = useRef(0);
  const prevErrorRef = useRef<string | null>(null);

  useEffect(() => {
    // Skip syntax errors — those won't resolve on refresh
    if (
      error &&
      !error.includes("SyntaxError") &&
      error !== prevErrorRef.current &&
      retriesRef.current < 3
    ) {
      retriesRef.current += 1;
      const timer = setTimeout(() => refresh(), 1500);
      prevErrorRef.current = error;
      return () => clearTimeout(timer);
    }
    if (!error) {
      prevErrorRef.current = null;
      retriesRef.current = 0;
    }
  }, [error, refresh]);

  return null;
}

// ============================================================================
// Types
// ============================================================================

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

interface Version {
  id: string;
  prompt: string;
  files: Record<string, string>;
  timestamp: number;
}

type DeviceSize = "desktop" | "tablet" | "mobile";

const DEVICE_WIDTHS: Record<DeviceSize, string> = {
  desktop: "100%",
  tablet: "768px",
  mobile: "375px",
};

// ============================================================================
// Suggestions
// ============================================================================

const SUGGESTIONS = [
  "A modern landing page for a SaaS startup",
  "A portfolio website with dark theme",
  "A pricing page with 3 tiers",
  "A dashboard with sidebar navigation",
  "A blog layout with cards",
];

const SuggestionItem = memo(
  ({
    text,
    onSuggestionClick,
  }: {
    text: string;
    onSuggestionClick: (text: string) => void;
  }) => {
    const handleClick = useCallback(
      () => onSuggestionClick(text),
      [onSuggestionClick, text],
    );
    return <Suggestion onClick={handleClick} suggestion={text} />;
  },
);
SuggestionItem.displayName = "SuggestionItem";

// ============================================================================
// Helpers
// ============================================================================

const EXT_TO_LANG: Record<string, BundledLanguage> = {
  tsx: "tsx",
  ts: "typescript",
  jsx: "jsx",
  js: "javascript",
  css: "css",
  html: "html",
  json: "json",
  md: "markdown",
};

function getLanguage(path: string): BundledLanguage {
  const ext = path.split(".").pop() ?? "";
  return EXT_TO_LANG[ext] ?? "text";
}

// ============================================================================
// File Tree Builder
// ============================================================================

interface TreeNode {
  name: string;
  path: string;
  children?: TreeNode[];
}

function buildTree(paths: string[]): TreeNode[] {
  const root: TreeNode[] = [];

  for (const filePath of paths) {
    const parts = filePath.replace(/^\//, "").split("/");
    let current = root;
    let currentPath = "";

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath += `/${part}`;
      const isFile = i === parts.length - 1;

      let existing = current.find((n) => n.name === part);
      if (!existing) {
        existing = { name: part, path: currentPath };
        if (!isFile) existing.children = [];
        current.push(existing);
      }
      if (!isFile && existing.children) {
        current = existing.children;
      }
    }
  }

  // Sort: folders first, then files, alphabetical within each
  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    return nodes
      .sort((a, b) => {
        const aIsFolder = !!a.children;
        const bIsFolder = !!b.children;
        if (aIsFolder !== bIsFolder) return aIsFolder ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((n) => (n.children ? { ...n, children: sortNodes(n.children) } : n));
  };

  return sortNodes(root);
}

function FileTreeNodes({ paths }: { paths: string[] }) {
  const tree = useMemo(() => buildTree(paths), [paths]);

  const renderNode = (node: TreeNode) => {
    if (node.children) {
      return (
        <FileTreeFolder key={node.path} path={node.path} name={node.name}>
          {node.children.map(renderNode)}
        </FileTreeFolder>
      );
    }
    return <FileTreeFile key={node.path} path={node.path} name={node.name} />;
  };

  return <>{tree.map(renderNode)}</>;
}

// ============================================================================
// Main Page
// ============================================================================

export default function Home() {
  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [status, setStatus] = useState<"ready" | "streaming" | "submitted">(
    "ready",
  );

  // Generated files from AI
  const [generatedFiles, setGeneratedFiles] = useState<Record<string, string>>(
    {},
  );

  // Version history
  const [versions, setVersions] = useState<Version[]>([]);
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  // Panel toggle: "preview" | "code"
  const [activePanel, setActivePanel] = useState<"preview" | "code">("preview");

  // Device size for responsive preview
  const [deviceSize, setDeviceSize] = useState<DeviceSize>("desktop");

  // Copy state
  const [copied, setCopied] = useState(false);

  // Selected file in code view
  const [selectedFile, setSelectedFile] = useState<string>("/App.tsx");

  // Error state
  const [error, setError] = useState<string | null>(null);

  // Last prompt for retry
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);

  // Terminal state
  const [showTerminal, setShowTerminal] = useState(false);
  const [terminalOutput, setTerminalOutput] = useState("");
  const [isTerminalStreaming, setIsTerminalStreaming] = useState(false);

  // Merge generated files with base template for Sandpack
  const sandpackFiles = useMemo(
    () => mergeTemplateFiles(generatedFiles),
    [generatedFiles],
  );

  const hasGeneratedCode = Object.keys(generatedFiles).length > 0;

  // All files (template + generated) for the file tree
  const allFiles = useMemo(() => {
    const merged: Record<string, string> = {};
    for (const [path, entry] of Object.entries(BASE_TEMPLATE_FILES)) {
      merged[path] = typeof entry === "string" ? entry : entry.code;
    }
    for (const [path, code] of Object.entries(generatedFiles)) {
      const normalized = path.startsWith("/") ? path : `/${path}`;
      merged[normalized] = code;
    }
    return merged;
  }, [generatedFiles]);

  const selectedFileContent = allFiles[selectedFile] ?? "";

  const handleCopy = useCallback(() => {
    if (activePanel === "code" && selectedFileContent) {
      navigator.clipboard.writeText(selectedFileContent);
    } else {
      const appCode = generatedFiles["/App.tsx"] || generatedFiles["App.tsx"];
      if (appCode) navigator.clipboard.writeText(appCode);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [generatedFiles, activePanel, selectedFileContent]);

  // Handle sending a message
  const handleSend = useCallback(
    async (promptMessage: PromptInputMessage) => {
      const text = promptMessage.text?.trim();
      if (!text || status !== "ready") return;

      setError(null);
      setLastPrompt(text);

      const userMsg: ChatMessage = {
        id: nanoid(),
        role: "user",
        content: text,
      };

      setMessages((prev) => [...prev, userMsg]);
      setInputText("");
      setStatus("submitted");

      // Create assistant placeholder
      const assistantId = nanoid();
      setMessages((prev) => [
        ...prev,
        { id: assistantId, role: "assistant", content: "" },
      ]);

      try {
        setStatus("streaming");

        const response = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: [...messages, userMsg].map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
        });

        if (!response.ok) throw new Error("Failed to generate");

        const reader = response.body?.getReader();
        if (!reader) throw new Error("No reader");

        const decoder = new TextDecoder();
        let fullContent = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          fullContent += chunk;

          // Update message content as it streams
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, content: fullContent } : m,
            ),
          );

          // Parse files from streaming content — only use complete files
          const parsed = parseFiles(fullContent);
          const completeFiles = parsed.isPartial
            ? getCompleteFiles(fullContent)
            : parsed.files;
          if (Object.keys(completeFiles).length > 0) {
            setGeneratedFiles(completeFiles);
            setActivePanel("preview");
            // Show terminal output during build
            if (!showTerminal) setShowTerminal(true);
            setIsTerminalStreaming(true);
            setTerminalOutput(
              "\x1b[36m⠋\x1b[0m Bundling files...\n" +
                Object.keys(parsed.files)
                  .map((f) => `\x1b[36m  ${f}\x1b[0m`)
                  .join("\n") +
                "\n",
            );
          }
        }

        // Final parse + save version
        const finalParsed = parseFiles(fullContent);
        if (Object.keys(finalParsed.files).length > 0) {
          setGeneratedFiles(finalParsed.files);
          const versionId = nanoid();
          setVersions((prev) => [
            ...prev,
            {
              id: versionId,
              prompt: text,
              files: finalParsed.files,
              timestamp: Date.now(),
            },
          ]);
          setActiveVersionId(versionId);
        }

        // Finalize terminal output
        setTerminalOutput((prev) => prev + "\x1b[32m✓\x1b[0m Build complete\n");
        setIsTerminalStreaming(false);
      } catch {
        setError("Failed to generate. Please try again.");
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content:
                    "Sorry, there was an error generating your code. Please try again.",
                }
              : m,
          ),
        );
      } finally {
        setStatus("ready");
      }
    },
    [messages, status],
  );

  const handleRetry = useCallback(() => {
    if (lastPrompt && status === "ready") {
      // Remove the last failed assistant message
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === "assistant" && last.content.startsWith("Sorry,")) {
          const withoutLast = prev.slice(0, -1);
          // Also remove the user message that triggered it
          if (withoutLast[withoutLast.length - 1]?.role === "user") {
            return withoutLast.slice(0, -1);
          }
          return withoutLast;
        }
        return prev;
      });
      setError(null);
      handleSend({ text: lastPrompt });
    }
  }, [lastPrompt, status, handleSend]);

  const handleSuggestionClick = useCallback((suggestion: string) => {
    setInputText(suggestion);
  }, []);

  const handleTextChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => setInputText(e.target.value),
    [],
  );

  const handleRestoreVersion = useCallback(
    (versionId: string) => {
      const version = versions.find((v) => v.id === versionId);
      if (version) {
        setGeneratedFiles(version.files);
        setActiveVersionId(versionId);
      }
    },
    [versions],
  );

  const handleUndo = useCallback(() => {
    const currentIdx = versions.findIndex((v) => v.id === activeVersionId);
    if (currentIdx > 0) {
      const prev = versions[currentIdx - 1];
      setGeneratedFiles(prev.files);
      setActiveVersionId(prev.id);
    }
  }, [versions, activeVersionId]);

  const handleDownload = useCallback(async () => {
    if (!hasGeneratedCode) return;
    const zip = new JSZip();

    // Add template files
    for (const [path, entry] of Object.entries(BASE_TEMPLATE_FILES)) {
      const code = typeof entry === "string" ? entry : entry.code;
      zip.file(path.replace(/^\//, ""), code);
    }

    // Add generated files (overwrite template files if same path)
    for (const [path, code] of Object.entries(generatedFiles)) {
      zip.file(path.replace(/^\//, ""), code);
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ai-builder-project.zip";
    a.click();
    URL.revokeObjectURL(url);
  }, [generatedFiles, hasGeneratedCode]);

  const handleReset = useCallback(() => {
    setMessages([]);
    setGeneratedFiles({});
    setInputText("");
    setActivePanel("preview");
    setDeviceSize("desktop");
    setVersions([]);
    setActiveVersionId(null);
    setShowHistory(false);
    setError(null);
    setLastPrompt(null);
    setShowTerminal(false);
    setTerminalOutput("");
  }, []);

  return (
    <div className="flex h-full w-full bg-background">
      {/* ================================================================ */}
      {/* LEFT: Chat Panel */}
      {/* ================================================================ */}
      <div className="flex w-[460px] min-w-[360px] flex-col border-r">
        {/* Header */}
        <div className="flex h-14 items-center justify-between border-b px-4">
          <div className="flex items-center gap-2">
            <SparklesIcon className="size-5 text-primary" />
            <h1 className="text-base font-semibold">AI Builder</h1>
          </div>
          {messages.length > 0 && (
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <RotateCcwIcon className="size-3.5" />
              New chat
            </button>
          )}
        </div>

        {/* Messages */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
              <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10">
                <SparklesIcon className="size-8 text-primary" />
              </div>
              <div className="text-center">
                <h2 className="text-xl font-semibold">
                  What do you want to build?
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Describe a website and I&apos;ll generate it for you
                </p>
              </div>
            </div>
          ) : (
            <Conversation className="flex-1">
              <ConversationContent className="gap-4 p-4">
                {messages.map((msg) => (
                  <Message from={msg.role} key={msg.id}>
                    <MessageContent
                      className={cn(
                        msg.role === "user"
                          ? "rounded-xl bg-secondary px-4 py-3"
                          : "",
                      )}
                    >
                      {msg.role === "assistant" ? (
                        <MessageResponse>{msg.content}</MessageResponse>
                      ) : (
                        msg.content
                      )}
                    </MessageContent>
                  </Message>
                ))}
              </ConversationContent>
              <ConversationScrollButton />
            </Conversation>
          )}

          {/* Error Banner */}
          {error && (
            <div className="flex items-center gap-2 border-t bg-destructive/10 px-4 py-2.5">
              <AlertCircleIcon className="size-4 shrink-0 text-destructive" />
              <p className="flex-1 text-xs text-destructive">{error}</p>
              <button
                onClick={handleRetry}
                className="flex items-center gap-1 rounded-md bg-destructive/20 px-2.5 py-1 text-xs font-medium text-destructive transition-colors hover:bg-destructive/30"
              >
                <RefreshCwIcon className="size-3" />
                Retry
              </button>
            </div>
          )}

          {/* Input Area */}
          <div className="border-t p-4">
            {messages.length === 0 && (
              <div className="mb-3">
                <Suggestions>
                  {SUGGESTIONS.map((s) => (
                    <SuggestionItem
                      key={s}
                      text={s}
                      onSuggestionClick={handleSuggestionClick}
                    />
                  ))}
                </Suggestions>
              </div>
            )}
            <PromptInput className="rounded-xl border" onSubmit={handleSend}>
              <PromptInputTextarea
                className="min-h-[60px]"
                onChange={handleTextChange}
                placeholder="Describe the website you want to build..."
                value={inputText}
              />
              <PromptInputFooter className="justify-end p-2">
                <PromptInputSubmit
                  disabled={status !== "ready" || !inputText.trim()}
                  status={status === "streaming" ? "streaming" : undefined}
                />
              </PromptInputFooter>
            </PromptInput>
          </div>
        </div>
      </div>

      {/* ================================================================ */}
      {/* RIGHT: Preview / Code Panel */}
      {/* ================================================================ */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Toolbar */}
        <div className="flex h-14 items-center justify-between border-b px-4">
          <div className="flex items-center gap-3">
            {/* Preview / Code Toggle */}
            <div className="flex items-center rounded-lg bg-secondary p-1">
              <button
                onClick={() => setActivePanel("preview")}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  activePanel === "preview"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <EyeIcon className="size-4" />
                Preview
              </button>
              <button
                onClick={() => setActivePanel("code")}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  activePanel === "code"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Code2Icon className="size-4" />
                Code
              </button>
            </div>

            {/* Terminal Toggle */}
            {hasGeneratedCode && (
              <button
                onClick={() => setShowTerminal((v) => !v)}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  showTerminal
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <TerminalSquareIcon className="size-4" />
                Terminal
              </button>
            )}

            {/* Device Size Toggle (only when preview is active) */}
            {activePanel === "preview" && (
              <div className="flex items-center gap-0.5">
                <button
                  onClick={() => setDeviceSize("desktop")}
                  className={cn(
                    "rounded-md p-1.5 transition-colors",
                    deviceSize === "desktop"
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title="Desktop"
                >
                  <MonitorIcon className="size-4" />
                </button>
                <button
                  onClick={() => setDeviceSize("tablet")}
                  className={cn(
                    "rounded-md p-1.5 transition-colors",
                    deviceSize === "tablet"
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title="Tablet"
                >
                  <TabletIcon className="size-4" />
                </button>
                <button
                  onClick={() => setDeviceSize("mobile")}
                  className={cn(
                    "rounded-md p-1.5 transition-colors",
                    deviceSize === "mobile"
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  title="Mobile"
                >
                  <SmartphoneIcon className="size-4" />
                </button>
              </div>
            )}
          </div>

          {/* Actions */}
          {hasGeneratedCode && (
            <div className="flex items-center gap-1">
              {versions.length > 1 && (
                <>
                  <button
                    onClick={handleUndo}
                    disabled={
                      !activeVersionId ||
                      versions.findIndex((v) => v.id === activeVersionId) === 0
                    }
                    className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-40 disabled:pointer-events-none"
                    title="Undo to previous version"
                  >
                    <Undo2Icon className="size-3.5" />
                    Undo
                  </button>
                  <button
                    onClick={() => setShowHistory((v) => !v)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors hover:bg-secondary hover:text-foreground",
                      showHistory
                        ? "bg-secondary text-foreground"
                        : "text-muted-foreground",
                    )}
                    title="Version history"
                  >
                    <HistoryIcon className="size-3.5" />
                    History
                  </button>
                  <div className="mx-1 h-4 w-px bg-border" />
                </>
              )}
              <button
                onClick={handleCopy}
                className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                {copied ? (
                  <CheckIcon className="size-3.5" />
                ) : (
                  <CopyIcon className="size-3.5" />
                )}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                onClick={handleDownload}
                className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <DownloadIcon className="size-3.5" />
                Download ZIP
              </button>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex flex-1 overflow-hidden">
          {/* Version History Sidebar */}
          {showHistory && versions.length > 0 && (
            <div className="flex w-56 flex-col border-r bg-background">
              <div className="flex h-10 items-center justify-between border-b px-3">
                <span className="text-xs font-medium text-muted-foreground">
                  Version History
                </span>
                <span className="text-xs text-muted-foreground">
                  {versions.length}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto">
                {[...versions].reverse().map((version, idx) => (
                  <button
                    key={version.id}
                    onClick={() => handleRestoreVersion(version.id)}
                    className={cn(
                      "flex w-full items-center gap-2 border-b px-3 py-2.5 text-left text-xs transition-colors hover:bg-secondary/50",
                      activeVersionId === version.id &&
                        "bg-secondary text-foreground",
                    )}
                  >
                    <ChevronRightIcon
                      className={cn(
                        "size-3 shrink-0 transition-opacity",
                        activeVersionId === version.id
                          ? "opacity-100"
                          : "opacity-0",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        v{versions.length - idx}
                      </p>
                      <p className="truncate text-muted-foreground">
                        {version.prompt}
                      </p>
                      <p className="mt-0.5 text-muted-foreground/70">
                        {new Date(version.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Preview / Code */}
          <div className="flex-1 overflow-hidden">
            {!hasGeneratedCode ? (
              <div className="flex size-full items-center justify-center text-muted-foreground">
                <div className="text-center">
                  {status === "streaming" || status === "submitted" ? (
                    <>
                      <LoaderIcon className="mx-auto mb-3 size-10 animate-spin opacity-50" />
                      <p className="text-lg font-medium">Generating...</p>
                      <p className="text-sm">Building your website</p>
                    </>
                  ) : (
                    <>
                      <SparklesIcon className="mx-auto mb-3 size-10 opacity-50" />
                      <p className="text-lg font-medium">No preview yet</p>
                      <p className="text-sm">Describe what you want to build</p>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <SandpackProvider
                files={sandpackFiles}
                theme="dark"
                customSetup={{
                  entry: "/index.tsx",
                  dependencies: {
                    react: "^19.0.0",
                    "react-dom": "^19.0.0",
                    "lucide-react": "^0.460.0",
                  },
                }}
                options={{
                  activeFile: "/App.tsx",
                  visibleFiles: Object.keys(generatedFiles).map((p) =>
                    p.startsWith("/") ? p : `/${p}`,
                  ),
                }}
              >
                <div className="relative flex size-full flex-col">
                  {/* Streaming overlay */}
                  {status === "streaming" && (
                    <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 bg-primary/90 px-3 py-1.5">
                      <LoaderIcon className="size-3.5 animate-spin text-primary-foreground" />
                      <span className="text-xs font-medium text-primary-foreground">
                        Updating preview...
                      </span>
                    </div>
                  )}
                  {activePanel === "preview" ? (
                    <div className="flex flex-1 items-start justify-center overflow-auto bg-muted/30 p-4">
                      <div
                        className={cn(
                          "h-full overflow-hidden rounded-lg border bg-white shadow-sm transition-all duration-300",
                          deviceSize === "desktop" && "w-full",
                          deviceSize !== "desktop" && "mx-auto",
                        )}
                        style={{
                          maxWidth: DEVICE_WIDTHS[deviceSize],
                        }}
                      >
                        <SandpackAutoRefresh />
                        <SandpackPreview
                          showOpenInCodeSandbox={false}
                          showRefreshButton
                          style={{ height: "100%" }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex size-full">
                      {/* File Tree Sidebar */}
                      <div className="w-56 shrink-0 overflow-y-auto border-r bg-background">
                        <FileTree
                          className="rounded-none border-0"
                          selectedPath={selectedFile}
                          onSelect={setSelectedFile}
                          defaultExpanded={new Set(["/src", "/components"])}
                        >
                          <FileTreeNodes paths={Object.keys(allFiles)} />
                        </FileTree>
                      </div>
                      {/* Code Display */}
                      <div className="flex flex-1 flex-col overflow-auto">
                        <CodeBlock
                          className="flex-1 rounded-none border-0"
                          code={selectedFileContent}
                          language={getLanguage(selectedFile)}
                          showLineNumbers
                        />
                      </div>
                    </div>
                  )}
                </div>
              </SandpackProvider>
            )}
          </div>
        </div>

        {/* Terminal Panel */}
        {showTerminal && (
          <Terminal
            className="h-48 shrink-0 rounded-none border-x-0 border-b-0"
            isStreaming={isTerminalStreaming}
            output={terminalOutput}
            onClear={() => setTerminalOutput("")}
          >
            <TerminalContent className="max-h-full" />
          </Terminal>
        )}
      </div>
    </div>
  );
}
