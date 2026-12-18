import {defineConfig} from 'vite';
import {Template} from '@huggingface/jinja';
const backend='http://127.0.0.1:3000';

export default defineConfig({
  plugins: [{
    name: 'jinja-app-shell',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return new Template(html).render({page_title: 'ED triage desk', language: 'en'});
      }
    }
  }],
  server: {proxy: {'/auth':backend, '/queue':backend, '/events':backend, '/Encounter':backend, '/alerts':backend}}
});
