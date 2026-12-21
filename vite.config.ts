import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Google AI Studio and most hosts inject the key as GEMINI_API_KEY (or API_KEY).
// We expose it to the browser bundle under process.env.* so the same code works
// locally (.env.local) and inside AI Studio. Never commit a real key.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const key = env.GEMINI_API_KEY || env.API_KEY || '';
  return {
    base: './', // relative asset paths so the build works from any folder or host
    plugins: [react(), tailwindcss()],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(key),
      'process.env.API_KEY': JSON.stringify(key),
    },
    server: { port: 3000, host: '0.0.0.0' },
  };
});
