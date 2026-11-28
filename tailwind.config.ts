import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#0a0b0d",
        canvas: "#0a0b0d",
        surface: "#111318",
        surfaceRaised: "#16191f",
        surfaceBorder: "#1e222b",
        accentSky: "#38BDF8",
        accentIndigo: "#6366F1",
        primary: {
          DEFAULT: "#2563eb",
          hover: "#1d4ed8",
        },
        instantly: {
          bg: "#0a0b0d",
          sidebar: "#0a0b0d",
          card: "#111318",
          cardHover: "#16191f",
          border: "#1e222b",
          borderLight: "#2c313a",
          blue: "#2563eb",
          blueHover: "#1d4ed8",
          text: "#f3f4f6",
          muted: "#9ca3af",
          darkMuted: "#6b7280",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["var(--font-mono)", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
