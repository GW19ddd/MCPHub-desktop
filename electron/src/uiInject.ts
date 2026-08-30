// Builds an IIFE string that is run inside the dashboard page via
// webContents.executeJavaScript. It mounts a small floating status bar and a
// log drawer inside a shadow root so injected styles cannot clash with the
// dashboard's Tailwind CSS. It is defensive: if window.mcphub is missing the
// whole block is skipped without touching the page.
export function buildInjectedScript(): string {
  return `
(() => {
  try {
    const api = window.mcphub;
    if (!api) return;

    const host = document.createElement('div');
    host.style.cssText = 'position: fixed; right: 12px; bottom: 12px; z-index: 99999; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;';
    const shadow = host.attachShadow({ mode: 'open' });
    document.body.appendChild(host);

    const style = document.createElement('style');
    style.textContent = [
      '* { box-sizing: border-box; margin: 0; }',
      '.chip { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 9999px; color: #fff; font-size: 12px; line-height: 1; cursor: pointer; user-select: none; box-shadow: 0 2px 8px rgba(0,0,0,0.25); background: #22c55e; }',
      '.chip.running { background: #22c55e; }',
      '.chip.starting { background: #eab308; }',
      '.chip.stopped { background: #ef4444; }',
      '.dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }',
      '.drawer { position: fixed; right: 12px; bottom: 48px; width: 480px; max-width: 90vw; height: 320px; display: none; flex-direction: column; background: #0f172a; color: #e2e8f0; border: 1px solid #334155; border-radius: 10px; box-shadow: 0 6px 24px rgba(0,0,0,0.4); font-size: 12px; overflow: hidden; }',
      '.drawer.open { display: flex; }',
      '.drawer-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-bottom: 1px solid #334155; background: #1e293b; }',
      '.drawer-title { font-weight: 600; }',
      '.drawer-actions { display: flex; gap: 6px; }',
      'button { background: #334155; color: #e2e8f0; border: 1px solid #475569; border-radius: 6px; padding: 3px 8px; font-size: 11px; cursor: pointer; }',
      'button:hover { background: #475569; }',
      'pre { flex: 1; overflow: auto; padding: 10px; white-space: pre-wrap; word-break: break-word; line-height: 1.45; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }'
    ].join('\\n');
    shadow.appendChild(style);

    const chip = document.createElement('div');
    chip.className = 'chip';
    chip.innerHTML = '<span class="dot"></span><span class="chip-text">MCPHub starting\u2026</span>';
    shadow.appendChild(chip);

    const drawer = document.createElement('div');
    drawer.className = 'drawer';
    drawer.innerHTML =
      '<div class="drawer-head">' +
      '<span class="drawer-title">Backend logs</span>' +
      '<span class="drawer-actions">' +
      '<button data-act="copy">Copy</button>' +
      '<button data-act="clear">Clear</button>' +
      '<button data-act="close">Close</button>' +
      '</span>' +
      '</div>' +
      '<pre data-role="log"></pre>';
    shadow.appendChild(drawer);

    const chipText = chip.querySelector('.chip-text');
    const logPre = drawer.querySelector('[data-role="log"]');

    const updateStatus = (p) => {
      if (!p) return;
      chip.className = 'chip ' + (p.state === 'running' ? 'running' : p.state === 'starting' ? 'starting' : 'stopped');
      if (chipText) {
        let text = 'MCPHub ' + (p.state === 'running' ? 'running' : p.state === 'starting' ? 'starting' : 'stopped');
        if (p.port) text += ' | port ' + p.port;
        if (p.total != null) text += ' | MCP ' + (p.connected || 0) + '/' + p.total;
        chipText.textContent = text;
      }
    };

    const appendLog = (lines) => {
      if (!logPre) return;
      for (const line of lines) {
        logPre.textContent += line + '\\n';
      }
      logPre.scrollTop = logPre.scrollHeight;
    };

    const toggleDrawer = () => {
      drawer.classList.toggle('open');
    };

    chip.addEventListener('click', toggleDrawer);

    drawer.addEventListener('click', (e) => {
      const act = e.target && e.target.dataset ? e.target.dataset.act : null;
      if (act === 'close') {
        drawer.classList.remove('open');
      } else if (act === 'clear') {
        if (logPre) logPre.textContent = '';
        if (api.clearLog) api.clearLog();
      } else if (act === 'copy') {
        if (logPre && navigator.clipboard) {
          navigator.clipboard.writeText(logPre.textContent).catch(() => {});
        }
      }
    });

    if (api.onStatus) {
      api.onStatus(updateStatus);
    }
    if (api.onLog) api.onLog(appendLog);
    if (api.onToggleLog) api.onToggleLog(toggleDrawer);
  } catch (e) {
    // Never let injected UI crash the dashboard page.
  }
})();
`;
}
