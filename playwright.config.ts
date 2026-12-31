import { defineConfig } from '@playwright/test';

/** CI has no GPU, and how fast it draws varies a lot between runs. */
const slow = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  timeout: slow ? 360_000 : 90_000,
  expect: { timeout: slow ? 150_000 : 40_000 }, // a software GPU takes a while to grow a dish
  workers: slow ? 1 : 2, // two browsers would share the same few cores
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
