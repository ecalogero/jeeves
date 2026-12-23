/**
 * StylistView tests
 *
 * Covers issues:
 *   #3  Feedback toast not in an aria-live region
 *   #19 Feedback toast has no close button (auto-dismisses in 3s)
 *   #24 Multi-day trip banner cannot be dismissed
 *   #25 "Personal Shopper" button appears twice on the same screen
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StylistView } from '../../components/StylistView';
import {
  mockMeeting,
  mockMeetings,
  mockOutfits,
  mockWardrobe,
  mockPreferences,
  mockWeather,
} from '../mocks/fixtures';

// Mock child components that make external calls or use complex APIs
vi.mock('../../components/WeeklyCalendarView', () => ({
  WeeklyCalendarView: ({ days }: any) =>
    React.createElement('div', { 'data-testid': 'weekly-calendar' }, `${days?.length ?? 0} days`),
}));

vi.mock('../../components/OutfitPreviewModal', () => ({
  OutfitPreviewModal: () => null,
}));

vi.mock('../../components/PackingListView', () => ({
  PackingListView: () =>
    React.createElement('div', { 'data-testid': 'packing-list' }),
}));

vi.mock('../../utils/weeklyPlanEngine', () => ({
  buildWeeklyFashionPlan: () => ({ days: [], summary: {} }),
}));

vi.mock('../../utils/packingEngine', () => ({
  detectMultiDayEvents: (meetings: any[]) => meetings.filter((m: any) => m.isMultiDay),
}));

const baseProps = {
  meetings: mockMeetings,
  selectedMeeting: mockMeeting,
  onSelectMeeting: vi.fn(),
  weather: mockWeather,
  outfits: mockOutfits,
  wardrobe: mockWardrobe,
  onTrainPreference: vi.fn(),
  onOpenCommute: vi.fn(),
  onOpenShopper: vi.fn(),
  onAddNewMeeting: vi.fn(),
  userPreferences: mockPreferences,
  isCalendarSynced: false,
  onSyncCalendar: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── Issue #3: Feedback toast aria-live ──────────────────────────────────────

describe('Issue #3 – Feedback toast aria-live region', () => {
  it('feedback toast is rendered inside an aria-live region', () => {
    render(<StylistView {...baseProps} />);

    // Switch to focus mode to access feedback buttons
    const focusBtn = screen.getByRole('button', { name: /daily meeting focus/i });
    fireEvent.click(focusBtn);

    // Try to trigger the toast by clicking a feedback button
    const thumbsUpBtn = screen.queryByRole('button', { name: /love it/i });
    if (thumbsUpBtn) {
      fireEvent.click(thumbsUpBtn);
    }

    // Check that there's an aria-live region in the document that covers notifications
    const liveRegion = document.querySelector('[aria-live]');
    expect(liveRegion).not.toBeNull();
  });

  it('feedback toast container has aria-live="polite" or aria-live="assertive"', () => {
    render(<StylistView {...baseProps} />);
    // Even before a toast appears, the container should exist in the DOM as an aria-live region
    // so screen readers are primed to announce changes
    const polite = document.querySelector('[aria-live="polite"]');
    const assertive = document.querySelector('[aria-live="assertive"]');
    // Currently fails: no aria-live region present
    expect(polite || assertive).not.toBeNull();
  });
});

// ─── Issue #19: Toast close button ───────────────────────────────────────────

describe('Issue #19 – Feedback toast close button', () => {
  it('feedback toast has a visible close button', () => {
    render(<StylistView {...baseProps} />);

    // Switch to focus mode via fireEvent to avoid userEvent hang
    const focusBtn = screen.getByRole('button', { name: /daily meeting focus/i });
    fireEvent.click(focusBtn);

    // Trigger a toast via feedback if available
    const thumbsUpBtn = screen.queryByRole('button', { name: /love it/i });
    if (thumbsUpBtn) {
      fireEvent.click(thumbsUpBtn);
      // After toast appears, check for a close button
      const closeBtn = screen.queryByRole('button', { name: /close|dismiss/i });
      expect(closeBtn).not.toBeNull();
    }
  });

  it('toast remains visible until user dismisses it (no auto-dismiss)', () => {
    render(<StylistView {...baseProps} />);

    // Switch to focus mode via fireEvent to avoid userEvent hang
    const focusBtn = screen.getByRole('button', { name: /daily meeting focus/i });
    fireEvent.click(focusBtn);

    const thumbsUpBtn = screen.queryByRole('button', { name: /love it/i });
    if (thumbsUpBtn) {
      fireEvent.click(thumbsUpBtn);
      // Toast should be visible immediately
      const toast = screen.queryByText(/stylist trained|recalibrated/i);
      expect(toast).toBeInTheDocument();

      // After dismissing with the close button, toast should be gone
      const closeBtn = screen.queryByRole('button', { name: /dismiss/i });
      expect(closeBtn).not.toBeNull();
      if (closeBtn) {
        fireEvent.click(closeBtn);
        expect(screen.queryByText(/stylist trained|recalibrated/i)).not.toBeInTheDocument();
      }
    }
  });
});

// ─── Issue #24: Trip banner dismissible ──────────────────────────────────────

describe('Issue #24 – Multi-day trip banner can be dismissed', () => {
  const multiDayMeeting = {
    ...mockMeeting,
    id: 'trip-1',
    title: 'Away Day Conference',
    isMultiDay: true,
  };

  it('trip banner has a dismiss/close button', () => {
    render(
      <StylistView
        {...baseProps}
        meetings={[multiDayMeeting as any, ...mockMeetings]}
      />,
    );
    // Currently fails: trip banner appears with no way to dismiss it
    const dismissBtn = screen.queryByRole('button', {
      name: /dismiss|close|hide|got it/i,
    });
    expect(dismissBtn).not.toBeNull();
  });

  it('trip banner disappears after the user clicks dismiss', () => {
    render(
      <StylistView
        {...baseProps}
        meetings={[multiDayMeeting as any, ...mockMeetings]}
      />,
    );
    const dismissBtn = screen.queryByRole('button', {
      name: /dismiss|close|hide|got it/i,
    });
    if (dismissBtn) {
      fireEvent.click(dismissBtn);
      // The banner specifically calls out "Multi-Day Trip Detected" — check that text is gone
      const banner = screen.queryByText(/multi.day trip detected/i);
      expect(banner).not.toBeInTheDocument();
    }
  });
});

// ─── Issue #25: Duplicate Personal Shopper button ────────────────────────────

describe('Issue #25 – Personal Shopper button not duplicated', () => {
  it('Personal Shopper button appears at most once in the stylist view', () => {
    render(<StylistView {...baseProps} />);
    const shopperBtns = screen.queryAllByRole('button', { name: /personal shopper/i });
    // Currently fails: button appears in top bar AND within the view content
    expect(shopperBtns.length).toBeLessThanOrEqual(1);
  });
});
