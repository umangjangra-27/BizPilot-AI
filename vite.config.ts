import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwindcss()],
  // Expose availability only. Server credentials never enter the client bundle.
  define: {
    "import.meta.env.ACCOUNTS_AVAILABLE": JSON.stringify(
      process.env.VERCEL !== "1" || Boolean(process.env.MONGODB_URI),
    ),
    "import.meta.env.CONNECTED_AVAILABLE": JSON.stringify(
      process.env.VERCEL !== "1" ||
        Boolean(
          process.env.SUPABASE_URL &&
          process.env.SUPABASE_PUBLISHABLE_KEY &&
          process.env.DATABASE_URL,
        ),
    ),
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react-runtime",
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: "three-core",
              test: /[\\/]three[\\/]build[\\/]three\.core\.js$/,
            },
            {
              name: "three-renderer",
              test: /[\\/]three[\\/]build[\\/]three\.module\.js$/,
            },
          ],
        },
      },
      onLog(level, log, handler) {
        if (
          log.code === "MODULE_LEVEL_DIRECTIVE" &&
          log.message.includes("use client")
        )
          return;
        handler(level, log);
      },
    },
  },
});
