import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import PortalEditor from '../../tools/world-inspectors/PortalEditor.jsx';

describe('PortalEditor', () => {
  it('shows destination spawn coordinates and bidirectional arrow for two-way links', () => {
    render(
      <PortalEditor
        embedded
        currentMapId="town"
        availableMaps={['town', 'inn']}
        portals={[
          { id: 'inn-door', x: 4, y: 7, z: 0, targetMap: 'inn', targetPortal: 'exit-door' },
        ]}
        portalsByMap={{
          inn: [{ id: 'exit-door', x: 2, y: 9, z: 1, targetMap: 'town', targetPortal: 'inn-door' }],
        }}
        onAdd={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText('⇄ inn:exit-door @ (2, 9, 1)')).toBeTruthy();
  });

  it('recognizes federated pxz:// cross-world portals via canonical targetUri', () => {
    render(
      <PortalEditor
        embedded
        currentMapId="town"
        availableMaps={['town']}
        portals={[
          { id: 'crossroads', x: 1, y: 1, z: 0, targetUri: 'pxz://crossroads/hub' },
          { id: 'festival-gate', x: 2, y: 1, z: 0, targetUri: 'pxz://festival/sanctum#east' },
        ]}
        portalsByMap={{}}
        onAdd={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText('Federated: pxz://crossroads/hub')).toBeTruthy();
    expect(screen.getByText('Federated: pxz://festival/sanctum#east')).toBeTruthy();
  });
});
