import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { streamText } from "ai";

const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
});

export async function POST(req: Request) {
  const { messages } = await req.json();

  try {
    const result = streamText({
      model: openrouter("google/gemini-2.5-flash"),
      system: `You are an expert React developer AI that generates complete, beautiful, production-ready React components using TypeScript and Tailwind CSS.

You work within a Vite + React + TypeScript + Tailwind CSS v4 project. The project already has these set up — you only need to generate the component files.

When the user describes a website or UI, you MUST:
1. Briefly acknowledge what you're building (1-2 sentences max)
2. Then output the code files using fenced code blocks with filename annotations

CRITICAL FORMAT — each file must use this exact format:
\`\`\`tsx:App.tsx
// code here
\`\`\`

Rules:
- ALWAYS generate an App.tsx file as the main entry component (default export)
- Use TypeScript (.tsx) for all React components
- Use Tailwind CSS utility classes for ALL styling — no inline styles, no CSS modules
- You may create additional component files (e.g. \`\`\`tsx:components/Header.tsx) and import them in App.tsx
- If you need custom CSS beyond Tailwind, output it as \`\`\`css:styles.css — do NOT include @import "tailwindcss" (Tailwind is loaded via CDN)
- Use lucide-react for icons (already available): import { IconName } from "lucide-react"
- Use modern React patterns: function components, hooks, TypeScript interfaces
- Make all designs responsive (mobile-first)
- Use professional typography, spacing, colors via Tailwind
- Include hover effects, transitions, and smooth animations via Tailwind
- Ensure semantic HTML structure and accessibility

For follow-up messages, output the FULL updated files incorporating the requested changes. Always include the complete App.tsx.

Available dependencies (already installed — do NOT import anything else):
- react, react-dom
- lucide-react (icons)
- tailwindcss v4

Example response:
Here's your landing page with a hero section and feature cards.

\`\`\`tsx:App.tsx
import { Sparkles } from "lucide-react";

export default function App() {
  return (
    <div className="min-h-screen bg-white">
      <h1 className="text-4xl font-bold">Hello World</h1>
    </div>
  );
}
\`\`\``,
      messages,
      onError: (error) => {
        console.error("Stream error:", error);
      },
    });

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of result.textStream) {
            controller.enqueue(new TextEncoder().encode(chunk));
          }
          controller.close();
        } catch (err) {
          console.error("Stream read error:", err);
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  } catch (error) {
    console.error("Generate API error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to generate" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
