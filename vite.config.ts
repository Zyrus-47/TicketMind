import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': '/src',
      'framer-motion': '/src/vendor/framer-motion.tsx',
      zustand: '/src/vendor/zustand.ts',
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
