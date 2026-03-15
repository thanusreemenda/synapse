module.exports = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ["\"Plus Jakarta Sans\"", "ui-sans-serif", "system-ui"],
        body: ["\"Inter\"", "ui-sans-serif", "system-ui"]
      },
      colors: {
        brand: {
          400: "#7ee787",
          500: "#4ade80",
          700: "#15803d"
        }
      }
    }
  },
  plugins: []
};
