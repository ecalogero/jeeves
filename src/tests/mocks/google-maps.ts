import { vi } from 'vitest';
import React from 'react';

vi.mock('@vis.gl/react-google-maps', () => ({
  APIProvider: ({ children }: { children: React.ReactNode }) => children,
  Map: ({ children }: { children?: React.ReactNode }) =>
    React.createElement('div', { 'data-testid': 'google-map', role: 'application', 'aria-label': 'Route map' }, children),
  useMapsLibrary: vi.fn(() => null),
  useMap: vi.fn(() => null),
}));
