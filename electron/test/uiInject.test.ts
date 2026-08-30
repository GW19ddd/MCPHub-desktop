import { buildInjectedScript } from '../src/uiInject.js';

describe('buildInjectedScript', () => {
  it('returns an IIFE string that mounts the UI into a shadow root', () => {
    const script = buildInjectedScript();
    expect(script).toContain('(() => {');
    expect(script).toContain('attachShadow');
    expect(script).toContain('mcphub');
    expect(script).toContain('position: fixed');
    expect(script).toContain('drawer');
    expect(script).toContain('Backend logs');
    // Defensive guard: bail out silently when window.mcphub is missing.
    expect(script).toContain('catch');
  });
});
