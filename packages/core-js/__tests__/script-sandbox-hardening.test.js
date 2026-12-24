import { describe, it, expect } from 'vitest';
import { scanScriptForForbidden } from '../src/engine/scripting/scriptApi.js';

describe('Script Sandbox Forbidden Patterns (Sprint 1)', () => {
  it('blocks direct Tauri IPC and desktop bridge access attempts', () => {
    expect(scanScriptForForbidden('local x = __TAURI__.core.invoke("quit_app")').ok).toBe(false);
    expect(
      scanScriptForForbidden('local x = __TAURI_INTERNALS__.invoke("read_local_file")').ok
    ).toBe(false);
    expect(scanScriptForForbidden('pixosDesktop.writeSave("slot1", "{}")').ok).toBe(false);
    expect(scanScriptForForbidden('window.pixosDesktop.quit()').ok).toBe(false);
    expect(scanScriptForForbidden('document.cookie = "pwn=1"').ok).toBe(false);
  });

  it('allows normal PixoScript gameplay code including benign variable names', () => {
    const benign = `
      local window = { open = true, label = "Manor Window" }
      local document = { title = "Clue #1" }
      pixos.dialogue("The " .. window.label .. " is ajar.")
    `;
    expect(scanScriptForForbidden(benign).ok).toBe(true);
  });
});
