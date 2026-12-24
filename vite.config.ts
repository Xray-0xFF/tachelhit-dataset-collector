import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import vercel from './vercel.json'

// `npm run preview` sends the production security headers, so the browser tests
// catch a policy that would block the app. Only the local Supabase is added.
const headers = Object.fromEntries(
  vercel.headers[0]!.headers.map((h) => [h.key, h.value.replace('https://*.supabase.co', 'https://*.supabase.co http://127.0.0.1:54321')]),
)

export default defineConfig({ plugins: [react(), tailwindcss()], preview: { headers } })
