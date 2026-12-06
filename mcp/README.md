# Studio video MCP server (Higgsfield + Vivix)

Lets Claude generate videos and images with your Higgsfield and Vivix keys.

Tools: `list_models`, `higgsfield_generate`, `vivix_generate`, `check_status`, `upload_file`.
Every `*_generate` call spends money on that provider's account.

## Set up (Windows, Claude desktop app)

1. In this `mcp` folder run once: `npm install`
2. Open the Claude desktop app > Settings > Developer > Edit Config, and add this
   inside `"mcpServers"` (change the path and paste your keys):

```json
"studio-video": {
  "command": "node",
  "args": ["C:\\Users\\Lenovo\\Downloads\\ads\\client\\higgsfield-studio\\mcp\\server.mjs"],
  "env": {
    "HF_KEY": "YOUR_KEY_ID:YOUR_KEY_SECRET",
    "VIVIX_API_KEY": "YOUR_VIVIX_KEY"
  }
}
```

3. Restart the Claude desktop app. Leave out a key you don't have; that provider's tools will say it's missing.

The keys stay in that config file on your computer and are sent only to
api.higgsfield.ai and api.vivix.ai.
