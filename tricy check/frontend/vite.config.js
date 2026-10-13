import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // THIS PROXY SECTION IS THE FIX
    proxy: {
      '/api': {
        target: 'https://tricycheck-api.onrender.com', // Points to your Backend
        changeOrigin: true,
        secure: false,
      },
    },
  },
})