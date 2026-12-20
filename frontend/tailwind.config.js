/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        fireline: {
          bg: '#0B1015',
          secondary: '#0F161D',
          panel: '#121A22',
          card: '#19232E',
          'panel-hover': '#1F2B38',
          border: '#24313F',
          'border-strong': '#334456',
          forest: '#1E3A52',
          fire: '#F97316',
          critical: '#EF4444',
          risk: '#38BDF8',
          contain: '#38BDF8',
          success: '#22C55E',
          warning: '#F59E0B',
          text: '#F1F5F9',
          muted: '#A1B1C3',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      keyframes: {
        pulseDot: {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.45', transform: 'scale(0.88)' },
        },
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'pulse-dot': 'pulseDot 1.8s ease-in-out infinite',
        'fade-in': 'fadeIn 0.25s ease-out',
      },
    },
  },
  plugins: [],
};
