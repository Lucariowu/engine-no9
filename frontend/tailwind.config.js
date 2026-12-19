/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0B0F17',
        surface: '#0F1623',
        elevated: '#141C2B',
        border: '#1E293B',
        sovereign: '#10B981',
        warning: '#F59E0B',
        rocyan: '#38BDF8',
        'm3-canvas': '#F8F9FA',
        'm3-tonal': '#F1F4F9',
        'm3-cobalt': '#1A73E8',
        'm3-cobalt-dark': '#1557B0',
        'm3-cobalt-container': '#E8F0FE',
      },
      fontFamily: {
        sans: [
          'Plus Jakarta Sans',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};
