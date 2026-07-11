import type { Config } from "tailwindcss";

// DESIGN.md (Apple design system) tokens
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#1d1d1f",
        paper: "#f5f5f7",
        accent: "#0071e3",
        link: "#0066cc",
        "link-dark": "#2997ff",
        surface: {
          1: "#272729",
          2: "#262628",
          3: "#28282a",
          4: "#2a2a2d",
          5: "#242426",
        },
      },
      borderRadius: {
        pill: "980px",
      },
      boxShadow: {
        card: "3px 5px 30px 0px rgba(0, 0, 0, 0.22)",
      },
      fontFamily: {
        sans: [
          "Pretendard",
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Text",
          "Helvetica Neue",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
