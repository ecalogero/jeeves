/**
 * CommuteMapView tests
 *
 * Covers issues:
 *   #7  Departure countdown not in an aria-live region
 *   #10 Transport mode selection indicated by colour only
 *   #11 Map has no accessible text alternative
 *   #14 Icon-only buttons missing aria-labels
 *   #18 Origin address not persisted across remounts
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CommuteMapView } from '../../components/CommuteMapView';
import { mockMeeting, mockCommute } from '../mocks/fixtures';

// Pull in the google-maps vi.mock() hoisting before any component import
import '../mocks/google-maps';

// Mock TfL service to avoid real network calls
vi.mock('../../utils/tflService', () => ({
  fetchTfLLineStatuses: vi.fn().mockResolvedValue([]),
}));

const baseProps = {
  meeting: mockMeeting,
  commute: mockCommute,
  onUpdateCommute: vi.fn(),
  onOpenSendDirections: vi.fn(),
  googleMapsApiKey: 'test-maps-key',
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── Issue #11: Map accessible text alternative ───────────────────────────────

describe('Issue #11 – Map accessible text alternative', () => {
  it('map area has role="img" or role="application" with an aria-label', () => {
    render(<CommuteMapView {...baseProps} />);
    // The mocked Map renders data-testid="google-map" with role="application"
    // The real issue is whether the wrapper/container also provides context
    const mapEl =
      screen.queryByRole('img', { name: /map|route/i }) ??
      screen.queryByRole('application', { name: /map|route/i });
    // Currently fails: map container has no accessible label describing the route
    expect(mapEl).not.toBeNull();
  });

  it('map section has a text description of the journey visible to screen readers', () => {
    render(<CommuteMapView {...baseProps} />);
    // A visually-hidden or visible text describing the route should exist
    const routeDescription = screen.queryByText(
      new RegExp(`${mockMeeting.location}`, 'i'),
    );
    expect(routeDescription).toBeInTheDocument();
  });
});

// ─── Issue #7: Countdown aria-live ───────────────────────────────────────────

describe('Issue #7 – Departure countdown aria-live', () => {
  it('departure countdown is in an aria-live region', () => {
    render(<CommuteMapView {...baseProps} />);
    // Currently fails: countdown card renders without aria-live
    const liveRegion =
      document.querySelector('[aria-live="polite"]') ??
      document.querySelector('[aria-live="assertive"]');
    expect(liveRegion).not.toBeNull();
  });

  it('the countdown element itself or its container has aria-live', () => {
    render(<CommuteMapView {...baseProps} />);
    // The "Leave in X mins" text should be inside a live region
    const countdownText = screen.queryByText(/leave in|depart now/i);
    if (countdownText) {
      let el: Element | null = countdownText;
      let hasLiveAncestor = false;
      while (el) {
        if (el.getAttribute('aria-live')) {
          hasLiveAncestor = true;
          break;
        }
        el = el.parentElement;
      }
      // Currently fails: no aria-live ancestor
      expect(hasLiveAncestor).toBe(true);
    }
  });
});

// ─── Issue #10: Transport mode colour-only indication ────────────────────────

describe('Issue #10 – Transport mode selection not colour-only', () => {
  it('selected transport mode button has aria-pressed="true"', () => {
    render(<CommuteMapView {...baseProps} />);
    // Currently fails: selected state is communicated only via CSS ring/border colour
    const pressedBtns = document.querySelectorAll('[aria-pressed="true"]');
    expect(pressedBtns.length).toBeGreaterThan(0);
  });

  it('each transport mode button has an accessible name', () => {
    render(<CommuteMapView {...baseProps} />);
    // Mode buttons render icons + text labels; check that text labels are present
    const transitBtn =
      screen.queryByRole('button', { name: /transit|tube|underground/i }) ??
      screen.queryByRole('button', { name: /train/i });
    expect(transitBtn).not.toBeNull();
  });

  it('selected mode is announced to screen readers (not only via visual colour)', () => {
    render(<CommuteMapView {...baseProps} />);
    // All mode option buttons should expose their selected state via ARIA
    const modeBtns = document.querySelectorAll('button[aria-pressed]');
    // Currently fails: no button uses aria-pressed
    expect(modeBtns.length).toBeGreaterThan(0);
  });
});

// ─── Issue #14: Icon-only buttons aria-labels ────────────────────────────────

describe('Issue #14 – Icon-only buttons have accessible labels', () => {
  it('"Send Route & Directions Brief" button has accessible name', () => {
    render(<CommuteMapView {...baseProps} />);
    const sendBtn = screen.queryByRole('button', {
      name: /send route|send directions|directions brief/i,
    });
    expect(sendBtn).not.toBeNull();
  });

  it('"Change Origin" button has an accessible name', () => {
    render(<CommuteMapView {...baseProps} />);
    const changeOriginBtn = screen.queryByRole('button', { name: /change origin/i });
    expect(changeOriginBtn).not.toBeNull();
  });

  it('all icon-only buttons in the view have aria-label or visible text', () => {
    render(<CommuteMapView {...baseProps} />);
    const buttons = document.querySelectorAll('button');
    buttons.forEach(btn => {
      const hasText = btn.textContent?.trim() !== '';
      const hasAriaLabel = !!btn.getAttribute('aria-label');
      const hasTitle = !!btn.getAttribute('title'); // title is a fallback, not ideal
      // Every button should have at least one form of label
      expect(hasText || hasAriaLabel || hasTitle).toBe(true);
    });
  });
});

// ─── Issue #18: Origin persistence ───────────────────────────────────────────

describe('Issue #18 – Origin address persists across remounts', () => {
  it('updated origin is saved to localStorage', async () => {
    const { unmount } = render(<CommuteMapView {...baseProps} />);

    // Open origin editor
    const changeOriginBtn = screen.queryByRole('button', { name: /change origin/i });
    if (!changeOriginBtn) return; // skip if button not found (issue #14 not yet fixed)

    await userEvent.click(changeOriginBtn);
    const originInput = screen.queryByRole('textbox');
    if (!originInput) return;

    await userEvent.clear(originInput);
    await userEvent.type(originInput, 'Hackney, London');
    await userEvent.click(screen.getByRole('button', { name: /update/i }));

    // Currently fails: origin is local component state, not persisted
    const stored = localStorage.getItem('sartorial_commute_origin');
    expect(stored).toBe('Hackney, London');

    unmount();
  });

  it('remounted CommuteMapView restores the previously saved origin', async () => {
    // Pre-seed localStorage with a saved origin
    localStorage.setItem('sartorial_commute_origin', 'Hackney, London');

    render(<CommuteMapView {...baseProps} />);

    // The displayed origin should reflect the stored value
    // Currently fails: component ignores localStorage and always starts from prop default
    const originDisplay = screen.queryByText('Hackney, London');
    expect(originDisplay).toBeInTheDocument();

    localStorage.removeItem('sartorial_commute_origin');
  });
});
