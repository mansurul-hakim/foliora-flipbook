import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      output: {
        postBanner:
          '/*! Foliora Flipbook — Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com> | All rights reserved. */\n',
        codeSplitting: {
          groups: [
            {
              name: 'three-vendor',
              test: /node_modules[\\/]three/,
            },
            {
              name: 'pdf-vendor',
              test: /node_modules[\\/]pdfjs-dist/,
            },
            {
              name: 'db-vendor',
              test: /node_modules[\\/]dexie/,
            },
          ],
        },
      },
    },
  },
});
