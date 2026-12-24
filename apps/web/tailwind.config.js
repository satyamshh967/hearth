/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // Touch screens keep a tapped button in its hover state otherwise.
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Atkinson Hyperlegible Next"', 'system-ui', 'sans-serif'],
        display: ['"Host Grotesk"', 'system-ui', 'sans-serif'],
        dyslexic: ['OpenDyslexic', 'Comic Sans MS', 'sans-serif'],
      },
      colors: {
        // Three materials: red lacquer, dark glass, white enamel. The lamp means "said to you" and nothing else.
        lacquer: '#D5380F',
        glass: '#1A1411',
        enamel: '#F5F2F0',
        ink: '#1D1512',
        lamp: '#FFCE3A',
        // These follow the material they are on; see index.css
        fg: 'var(--fg)',
        soft: 'var(--soft)',
        unsettled: 'var(--unsettled)', // words that can still change
        key: 'var(--key)',
        'key-hover': 'var(--key-hover)',
        good: 'var(--good)',
        warn: 'var(--warn)',
        translated: 'var(--translated)',
      },
    },
  },
  // A phone lying on its side: everything around the captions shrinks. Its utilities need a !, to win over sm:
  plugins: [({ addVariant }) => addVariant('short', '@media (max-height: 500px)')],
};
