import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({ plugins: [react(), VitePWA({ registerType: 'autoUpdate', workbox: { importScripts: ['push-sw.js'] }, manifest: {
  name: 'Habit Tracker', short_name: 'Habits', display: 'standalone', theme_color: '#1D4ED8', background_color: '#F8FAFC',
  icons: [192, 512].map(n => ({ src: `icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png' })) } })] })
