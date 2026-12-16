import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 开发期通过代理把 /api 与 /storage 转发到 Go 后端，前端代码里只写相对路径，
// 避免跨域并便于生产环境同域部署。
export default defineConfig({
  plugins: [vue()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8080', changeOrigin: true },
      '/storage': { target: 'http://127.0.0.1:8080', changeOrigin: true }
    }
  }
})
