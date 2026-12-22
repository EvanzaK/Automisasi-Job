/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      colors: {
        temu: {
          bg: '#f8f9fc',
          surface: '#ffffff',
          border: '#eaeaf2',
          'border-strong': '#d8d8e6',
          ink: '#1e1e33',
          'ink-secondary': '#4d4e61',
          muted: '#626376',
          primary: '#5e43d4',
          'primary-hover': '#4e35bc',
          'primary-soft': '#f1efff',
          'primary-soft-hover': '#e5e1ff',
          'primary-tint': '#eae7ff',
          'primary-ring': '#674bdd',
          panel: '#f5f5fa',
          success: '#00aa59',
        },
      },
      boxShadow: {
        card: '0 1px 3px rgba(30, 30, 51, 0.04), 0 4px 16px rgba(30, 30, 51, 0.03)',
        modal: '0 16px 48px rgba(30, 30, 51, 0.14), 0 2px 8px rgba(30, 30, 51, 0.06)',
      },
    },
  },
  plugins: [],
};
