/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#1a1a1a',
        bg2: '#202020',
        panel: '#262626',
        border: '#333333',
        text: '#d4d4d4',
        muted: '#8a8a8a',
        accent: '#e0e0e0',
        profit: '#5c7a5c',
        loss: '#7a5c5c',
      },
    },
  },
  plugins: [],
}