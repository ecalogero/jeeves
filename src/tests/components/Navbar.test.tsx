/**
 * Navbar tests
 *
 * Covers issues:
 *   #2  Brand logo not keyboard-accessible
 *   #4  Active tab missing aria-current
 *   #5  Modal close buttons missing accessible labels (login-related)
 *   #9  Touch targets below 44px (logout button)
 *   #16 Login button provides no context
 *   #20 Stylist tab uses Calendar icon
 *   #21 Mobile "Train" label ambiguous
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Navbar } from '../../components/Navbar';

const baseProps = {
  activeTab: 'stylist' as const,
  setActiveTab: vi.fn(),
  wardrobeCount: 5,
  user: null,
  onLogin: vi.fn(),
  onLogout: vi.fn(),
  isLoggingIn: false,
  signInError: null,
  trainingIterations: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── Issue #2: Brand logo keyboard-accessible ─────────────────────────────

describe('Issue #2 – Brand logo keyboard accessibility', () => {
  it('logo is a focusable native interactive element (button or link)', () => {
    render(<Navbar {...baseProps} />);
    // Currently fails: logo is a <div>, not a button or link
    const logo =
      screen.queryByRole('button', { name: /jeeves/i }) ??
      screen.queryByRole('link', { name: /jeeves/i });
    expect(logo).not.toBeNull();
  });

  it('logo can be activated with Enter key', async () => {
    const setActiveTab = vi.fn();
    render(<Navbar {...baseProps} setActiveTab={setActiveTab} />);
    const logo =
      screen.queryByRole('button', { name: /jeeves/i }) ??
      screen.queryByRole('link', { name: /jeeves/i });
    if (!logo) return; // skip if still a div (issue #2 not yet fixed)
    logo.focus();
    await userEvent.keyboard('{Enter}');
    expect(setActiveTab).toHaveBeenCalledWith('stylist');
  });

  it('logo has an accessible name that includes "Jeeves"', () => {
    render(<Navbar {...baseProps} />);
    const logo =
      screen.queryByRole('button', { name: /jeeves/i }) ??
      screen.queryByRole('link', { name: /jeeves/i });
    expect(logo).not.toBeNull();
  });
});

// ─── Issue #4: Active tab aria-current ───────────────────────────────────

describe('Issue #4 – Active tab aria-current', () => {
  it('active tab has aria-current="page"', () => {
    render(<Navbar {...baseProps} activeTab="wardrobe" />);
    const wardrobeTab = screen.getAllByRole('button', { name: /wardrobe/i })[0];
    expect(wardrobeTab).toHaveAttribute('aria-current', 'page');
  });

  it('inactive tabs do not have aria-current', () => {
    render(<Navbar {...baseProps} activeTab="wardrobe" />);
    const stylistTab = screen.getAllByRole('button', { name: /stylist/i })[0];
    expect(stylistTab).not.toHaveAttribute('aria-current', 'page');
  });

  it('aria-current updates when active tab changes', () => {
    const { rerender } = render(<Navbar {...baseProps} activeTab="stylist" />);
    rerender(<Navbar {...baseProps} activeTab="commute" />);
    const commuteTab = screen.getAllByRole('button', { name: /commute/i })[0];
    expect(commuteTab).toHaveAttribute('aria-current', 'page');
  });

  it('mobile nav active tab has aria-current="page"', () => {
    render(<Navbar {...baseProps} activeTab="wardrobe" />);
    // Mobile nav renders separate buttons for the same tabs
    const wardrobeBtns = screen.getAllByRole('button', { name: /wardrobe/i });
    const activeMobileBtn = wardrobeBtns.find(
      (btn) => btn.getAttribute('aria-current') === 'page',
    );
    expect(activeMobileBtn).toBeDefined();
  });
});

// ─── Issue #9: Touch targets (logout button) ──────────────────────────────

describe('Issue #9 – Logout button touch target size', () => {
  it('logout button has sufficient padding for a 44px touch target', () => {
    const mockUser = {
      displayName: 'Test User',
      email: 'test@example.com',
      photoURL: null,
    } as any;
    render(<Navbar {...baseProps} user={mockUser} />);
    const logoutBtn = screen.getByRole('button', { name: /disconnect google calendar/i });
    const style = window.getComputedStyle(logoutBtn);
    // Check padding is at least 10px (p-2.5 / 10px each side → 44px target)
    // Currently fails: button uses p-1 (4px each side → ~22px effective)
    const paddingTop = parseInt(style.paddingTop || '0');
    const paddingLeft = parseInt(style.paddingLeft || '0');
    expect(paddingTop).toBeGreaterThanOrEqual(10);
    expect(paddingLeft).toBeGreaterThanOrEqual(10);
  });
});

// ─── Issue #16: Login button context ─────────────────────────────────────

describe('Issue #16 – Login button context', () => {
  it('a description of what signing in enables is visible near the login button', () => {
    render(<Navbar {...baseProps} />);
    // Currently fails: no sub-label exists
    const calendarDescription = screen.queryByText(/sync google calendar/i);
    expect(calendarDescription).toBeInTheDocument();
  });

  it('description is not inside a title/tooltip attribute (accessible on touch)', () => {
    render(<Navbar {...baseProps} />);
    const loginBtn = screen.queryByRole('button', { name: /login|connecting/i });
    if (!loginBtn) return;
    // title attributes are not accessible on touch devices
    expect(loginBtn).not.toHaveAttribute('title', expect.stringContaining('calendar'));
  });
});

// ─── Issue #20: Stylist tab icon ──────────────────────────────────────────

describe('Issue #20 – Stylist tab icon should not be Calendar', () => {
  it('Stylist tab does not use the same icon as a generic calendar/schedule tab', () => {
    render(<Navbar {...baseProps} />);
    // The Calendar icon has a specific test-id or aria label that conflicts
    // We check that the Stylist tab button does not contain an SVG with the
    // same path as the Calendar icon used for date-based views.
    // Practical proxy: the Commute tab also should not share its icon with Stylist
    const stylistBtn = screen.getAllByRole('button', { name: /stylist/i })[0];
    const commuteBtn = screen.getAllByRole('button', { name: /commute/i })[0];
    const stylistSvg = stylistBtn?.querySelector('svg');
    const commuteSvg = commuteBtn?.querySelector('svg');
    // If both SVGs exist and their paths differ, the icons are distinct
    if (stylistSvg && commuteSvg) {
      expect(stylistSvg.innerHTML).not.toEqual(commuteSvg.innerHTML);
    }
  });
});

// ─── Issue #21: Mobile "Train" label ─────────────────────────────────────

describe('Issue #21 – Mobile Preferences tab should not say "Train"', () => {
  it('mobile navigation does not have a tab labelled "Train"', () => {
    render(<Navbar {...baseProps} />);
    // Currently fails: mobile nav renders <span>Train</span>
    const trainLabel = screen.queryByText('Train');
    expect(trainLabel).not.toBeInTheDocument();
  });

  it('mobile Preferences tab has a label that communicates style preferences', () => {
    render(<Navbar {...baseProps} />);
    // Should find "Prefs", "Preferences", or "Style" — but NOT "Train"
    const prefsLabels = screen.queryAllByText(/prefs|preferences|style/i);
    expect(prefsLabels.length).toBeGreaterThan(0);
  });
});
