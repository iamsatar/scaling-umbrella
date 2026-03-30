"use client";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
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
import { CodeBlock } from "@/components/ai-elements/code-block";
import { cn } from "@/lib/utils";
import { nanoid } from "nanoid";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  Code2Icon,
  EyeIcon,
  SparklesIcon,
  DownloadIcon,
  CopyIcon,
  CheckIcon,
  RotateCcwIcon,
} from "lucide-react";

// ============================================================================
// Types
// ============================================================================

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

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
      [onSuggestionClick, text]
    );
    return <Suggestion onClick={handleClick} suggestion={text} />;
  }
);
SuggestionItem.displayName = "SuggestionItem";

// ============================================================================
// Preview Panel
// ============================================================================

function PreviewPanel({ code }: { code: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (iframeRef.current && code) {
      const doc = iframeRef.current.contentDocument;
      if (doc) {
        doc.open();
        doc.write(code);
        doc.close();
      }
    }
  }, [code]);

  if (!code) {
    return (
      <div className="flex size-full items-center justify-center text-muted-foreground">
        <div className="text-center">
          <SparklesIcon className="mx-auto mb-3 size-10 opacity-50" />
          <p className="text-lg font-medium">No preview yet</p>
          <p className="text-sm">Describe what you want to build</p>
        </div>
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      className="size-full border-0 bg-white"
      title="Preview"
      sandbox="allow-scripts"
    />
  );
}

// ============================================================================
// Code Panel
// ============================================================================

function CodePanel({
  code,
  onCopy,
  copied,
}: {
  code: string;
  onCopy: () => void;
  copied: boolean;
}) {
  if (!code) {
    return (
      <div className="flex size-full items-center justify-center text-muted-foreground">
        <div className="text-center">
          <Code2Icon className="mx-auto mb-3 size-10 opacity-50" />
          <p className="text-lg font-medium">No code yet</p>
          <p className="text-sm">Start a conversation to generate code</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative size-full overflow-auto">
      <button
        onClick={onCopy}
        className="absolute right-3 top-3 z-10 flex items-center gap-1.5 rounded-md bg-secondary px-2.5 py-1.5 text-xs text-secondary-foreground transition-colors hover:bg-secondary/80"
      >
        {copied ? (
          <CheckIcon className="size-3.5" />
        ) : (
          <CopyIcon className="size-3.5" />
        )}
        {copied ? "Copied" : "Copy"}
      </button>
      <CodeBlock
        code={code}
        language="html"
        showLineNumbers
        className="size-full rounded-none border-0 [&>div]:size-full"
      />
    </div>
  );
}

// ============================================================================
// Main Page
// ============================================================================

export default function Home() {
  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [status, setStatus] = useState<"ready" | "streaming" | "submitted">(
    "ready"
  );

  // Generated code
  const [generatedCode, setGeneratedCode] = useState("");

  // Panel toggle: "preview" | "code"
  const [activePanel, setActivePanel] = useState<"preview" | "code">(
    "preview"
  );

  // Copy state
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    if (generatedCode) {
      navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [generatedCode]);

  // Handle sending a message
  const handleSend = useCallback(
    async (promptMessage: PromptInputMessage) => {
      const text = promptMessage.text?.trim();
      if (!text || status !== "ready") return;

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
              m.id === assistantId ? { ...m, content: fullContent } : m
            )
          );

          // Extract code from the streaming content
          const codeMatch = fullContent.match(
            /```html\n([\s\S]*?)```/
          );
          if (codeMatch) {
            setGeneratedCode(codeMatch[1]);
            setActivePanel("preview");
          } else {
            // Check if we're still inside an unclosed code block
            const partialMatch = fullContent.match(
              /```html\n([\s\S]*)$/
            );
            if (partialMatch) {
              setGeneratedCode(partialMatch[1]);
              setActivePanel("preview");
            }
          }
        }

        // Final code extraction
        const finalCodeMatch = fullContent.match(
          /```html\n([\s\S]*?)```/
        );
        if (finalCodeMatch) {
          setGeneratedCode(finalCodeMatch[1]);
        }
      } catch {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content:
                    "Sorry, there was an error generating your website. Please try again.",
                }
              : m
          )
        );
      } finally {
        setStatus("ready");
      }
    },
    [messages, status]
  );

  const handleSuggestionClick = useCallback((suggestion: string) => {
    setInputText(suggestion);
  }, []);

  const handleTextChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => setInputText(e.target.value),
    []
  );

  const handleDownload = useCallback(() => {
    if (!generatedCode) return;
    const blob = new Blob([generatedCode], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "index.html";
    a.click();
    URL.revokeObjectURL(url);
  }, [generatedCode]);

  const handleReset = useCallback(() => {
    setMessages([]);
    setGeneratedCode("");
    setInputText("");
    setActivePanel("preview");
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
                          : ""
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
            <PromptInput
              className="rounded-xl border"
              onSubmit={handleSend}
            >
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
          {/* Toggle */}
          <div className="flex items-center rounded-lg bg-secondary p-1">
            <button
              onClick={() => setActivePanel("preview")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                activePanel === "preview"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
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
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Code2Icon className="size-4" />
              Code
            </button>
          </div>

          {/* Actions */}
          {generatedCode && (
            <div className="flex items-center gap-1">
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
                Download
              </button>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-hidden">
          {activePanel === "preview" ? (
            <PreviewPanel code={generatedCode} />
          ) : (
            <CodePanel
              code={generatedCode}
              onCopy={handleCopy}
              copied={copied}
            />
          )}
        </div>
      </div>
    </div>
  );
}
