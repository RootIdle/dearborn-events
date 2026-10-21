// Explore Dearborn Tailwind preset. Usage: presets: [require('./brand/tokens/tailwind.preset.js')]
// Colors read CSS variables from tokens.css so dark mode works automatically.
module.exports = {
  theme: {
    extend: {
      colors: {
        teal: 'var(--brand-teal)', amber: 'var(--brand-amber)',
        ink: 'var(--ink)', muted: 'var(--ink-muted)',
        surface: 'var(--surface)', tint: 'var(--surface-tint)', 'on-brand': 'var(--on-brand)',
      },
      fontFamily: { sans: ['Outfit', 'system-ui', 'sans-serif'] },
      borderRadius: { sm: '8px', md: '16px' },
    },
  },
};
