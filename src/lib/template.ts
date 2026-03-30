import type { SandpackFiles } from "@codesandbox/sandpack-react";

/**
 * Base Vite + React + Tailwind template files.
 * The AI generates /App.tsx and optional extra component files.
 * These template files provide the boilerplate that never changes.
 */

export const BASE_TEMPLATE_FILES: SandpackFiles = {
  "/index.tsx": {
    code: `import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);`,
    hidden: true,
  },
  "/index.html": {
    code: `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>AI Builder Preview</title>
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>`,
    hidden: true,
  },
  "/styles.css": {
    code: `@import "tailwindcss";

/* Base styles */
body {
  margin: 0;
  min-height: 100vh;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}`,
  },
  "/tsconfig.json": {
    code: JSON.stringify(
      {
        compilerOptions: {
          target: "ESNext",
          lib: ["DOM", "DOM.Iterable", "ESNext"],
          allowJs: false,
          skipLibCheck: true,
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          strict: true,
          forceConsistentCasingInFileNames: true,
          module: "ESNext",
          moduleResolution: "Node",
          resolveJsonModule: true,
          isolatedModules: true,
          jsx: "react-jsx",
        },
        include: ["."],
      },
      null,
      2
    ),
    hidden: true,
  },
  "/package.json": {
    code: JSON.stringify(
      {
        scripts: {
          dev: "vite",
          start: "vite",
          build: "vite build",
        },
        dependencies: {
          react: "^19.0.0",
          "react-dom": "^19.0.0",
          "lucide-react": "^0.460.0",
          tailwindcss: "^4.0.0",
        },
        devDependencies: {
          "@types/react": "^19.0.0",
          "@types/react-dom": "^19.0.0",
          typescript: "^5.0.0",
        },
        main: "/index.tsx",
      },
      null,
      2
    ),
    hidden: true,
  },
};

/** Default App.tsx shown before any generation */
export const DEFAULT_APP_CODE = `export default function App() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-gray-900">AI Builder</h1>
        <p className="mt-2 text-lg text-gray-600">
          Describe what you want to build
        </p>
      </div>
    </div>
  );
}`;

/** Merges AI-generated files into the base template */
export function mergeTemplateFiles(
  generatedFiles: Record<string, string>
): SandpackFiles {
  const merged: SandpackFiles = { ...BASE_TEMPLATE_FILES };

  for (const [path, code] of Object.entries(generatedFiles)) {
    // Ensure paths start with /
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    merged[normalizedPath] = { code };
  }

  // Ensure there's always an App.tsx
  if (!merged["/App.tsx"]) {
    merged["/App.tsx"] = { code: DEFAULT_APP_CODE };
  }

  return merged;
}
