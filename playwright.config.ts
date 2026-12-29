import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 2,
  use: {
    baseURL: 'http://localhost:4199',
    channel: 'chrome',
    // SwiftShader renders on the CPU, so the tests see the same pixels with or without a GPU.
    launchOptions: {
      args: [
        '--enable-unsafe-webgpu',
        '--use-webgpu-adapter=swiftshader',
        '--enable-features=Vulkan',
        '--use-vulkan=swiftshader',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  webServer: { command: 'npm run build && npx vite preview --port 4199 --strictPort', port: 4199 },
});
