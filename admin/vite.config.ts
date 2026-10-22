import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Served from exploredearborn.com/admin; site/build.mjs copies dist/ there.
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  server: { port: 5174 },
});
