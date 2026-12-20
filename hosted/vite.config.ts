import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwindcss()],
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
