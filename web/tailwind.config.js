/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        claude: "#d97757",
        copilot: "#6e7681",
      },
    },
  },
  plugins: [],
};
