export const APP_NAME = 'MCPHub';
export const AUTH_TOKEN_KEY = 'mcphub_token';
export const DEFAULT_ADMIN_USERNAME = 'admin';
export const DEFAULT_ADMIN_PASSWORD = 'admin123';
export const PORT_RANGE_START = 3000;
export const PORT_RANGE_END = 3100;
// How many times to re-pick a port and restart the backend when the initial
// bind fails (e.g. a race with another process grabbing the port first).
export const MAX_START_ATTEMPTS = 5;
// Grace period for the backend to report healthy before we assume the bind
// failed silently and retry on a fresh port.
export const STARTUP_READY_TIMEOUT_MS = 30000;
export const LOG_RING_BUFFER_SIZE = 2000;
export const HEALTH_POLL_INTERVAL_MS = 1000;
export const STATUS_PUSH_INTERVAL_MS = 1000;
export const DEFAULT_MCP_SETTINGS_FILENAME = 'mcp_settings.json';
export const APP_CONFIG_FILENAME = 'app-config.json';
