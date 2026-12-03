import { defineConfig } from 'vite';

export default defineConfig({
    root: 'src',
    envDir: false,
    server: {
        host: '127.0.0.1',
        proxy: { '/api': process.env.MARKETLAB_API_ORIGIN || 'http://127.0.0.1:8000' },
    },
    build: { outDir: '../dist', emptyOutDir: true, cssCodeSplit: false, assetsInlineLimit: Infinity },
});
