import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/crypto/',
  plugins: [react()],
  server: {
    port: 5177,
    proxy: {
      '^/(auth|crypto|items|dashboards|flows|health)': {
        target: 'http://localhost:8056',
        changeOrigin: true,
      },
    },
  },
});
