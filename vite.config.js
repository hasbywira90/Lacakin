import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { agentPlugin } from './server/agent-plugin.js'
export default defineConfig({ plugins: [react(), agentPlugin()] })
