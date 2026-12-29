import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 40_000 }, // a software GPU on a busy CI machine takes a while to grow a dish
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
