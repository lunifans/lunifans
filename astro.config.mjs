import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://lunifans.com',
  output: 'static',
  publicDir: './.cache/site/public',
  vite: { plugins: [tailwindcss()] },
});
