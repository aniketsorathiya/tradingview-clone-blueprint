import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { meridianProviderProxy } from './scripts/providerProxy';

// Tauri expects a fixed port in dev mode and dist/ output for desktop packaging.
// meridianProviderProxy serves real direct fetches for Dukascopy, Binance, Twelve Data, and CryptoHFTData (no invented prices).
// Server-only env vars (like TWELVEDATA_API_KEY, CRYPTOHFTDATA_API_KEY in .env.local) stay on the Node server and never enter client JS.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [
      react(),
      meridianProviderProxy({
        twelvedataApiKey: env.TWELVEDATA_API_KEY,
        cryptohftdataApiKey: env.CRYPTOHFTDATA_API_KEY,
        telegramBotToken: env.TELEGRAM_BOT_TOKEN,
        telegramChatId: env.TELEGRAM_CHAT_ID,
        discordWebhookUrl: env.DISCORD_WEBHOOK_URL,
      }),
    ],
    clearScreen: false,
    server: {
      port: 1420,
      strictPort: true,
      host: '127.0.0.1',
    },
    envPrefix: ['VITE_', 'TAURI_ENV_'],
    build: {
      target: 'es2022',
      outDir: 'dist',
      sourcemap: true,
    },
  };
});
