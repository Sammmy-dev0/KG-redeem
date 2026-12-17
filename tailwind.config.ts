import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        vault: {
          bg: "var(--vault-bg, #071B10)",
          secondary: "var(--vault-secondary, #102719)",
          card: "var(--vault-card, #153522)",
          accent: "var(--vault-accent, #65D99A)",
          text: "#F5F7F5",
          muted: "#A5B5A9",
        },
      },
    },
  },
  plugins: [],
};

export default config;
