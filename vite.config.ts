import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative paths so the same build runs from a file (Windows) and inside the phone apps.
export default defineConfig({ base: "./", plugins: [react()] });
