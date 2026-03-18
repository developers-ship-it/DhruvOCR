/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          dark: '#0f6b59', // Dark green header
          light: '#20b2aa', // Lighter green for accents/buttons
          bg: '#f8f9fa' // Light background
        }
      }
    },
  },
  plugins: [],
}
