import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Los lineamientos están fuera de `web/`: en desarrollo hay que permitir esa carpeta, y solo esa.
  server: { fs: { allow: ['.', '../data/docs'] } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/pruebas/preparar.ts'],
    // Vitest vacía los .css: contraste.test.ts los lee como texto.
    css: { include: [/\.css\?raw$/] },
  },
})
