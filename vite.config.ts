import { defineConfig } from 'vite';

export default defineConfig(async ({ mode }) => ({
  base: './',
  plugins: mode === 'analyze'
    ? [(await import('rollup-plugin-visualizer')).visualizer({
        filename: 'bundle-report.html',
        gzipSize: true,
        brotliSize: true,
      })]
    : [],
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        if (
          warning.code === 'MODULE_LEVEL_DIRECTIVE' &&
          warning.id?.includes('/node_modules/') &&
          warning.message.includes('"use client"')
        ) return;
        warn(warning);
      },
    },
  },
}));
