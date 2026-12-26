import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        ground: '#F7F9F8',
        panel: '#FFFFFF',
        water: '#E4EFF3',
        ink: '#14232B',
        muted: '#4E626B',
        line: '#D8E2E0',
        action: '#0B6E69',
        'action-soft': '#E6F2F1',
        pressure: '#A64B17',
        'pressure-soft': '#FDF2EA',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Georgia', 'serif'],
        sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
