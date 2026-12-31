import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/gsa-digital-engineering/pro/',
  plugins: [react()],
})
