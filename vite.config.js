import {defineConfig} from 'vite';

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [{
    name: 'daydrop-public-manifest',
    transformIndexHtml: {
      order: 'pre',
      handler: html => html.replace('href="./manifest.json"', 'href="/manifest.json"'),
    },
  }],
  build: {outDir: 'dist', emptyOutDir: true},
});
