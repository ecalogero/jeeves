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
import { render, screen } from '@testing-library/react';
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
  it('feedback toast is rendered inside an aria-live region', async () => {
    render(<StylistView {...baseProps} />);

    // Switch to focus mode to access feedback buttons
    const focusBtn = screen.getByRole('button', { name: /daily meeting focus/i });
    await userEvent.click(focusBtn);

    // Try to trigger the toast by clicking a feedback button
    const thumbsUpBtn = screen.queryByRole('button', { name: /thumbs up|love it/i });
    if (thumbsUpBtn) {
      await userEvent.click(thumbsUpBtn);
    }

    // Check that there's an aria-live region in the document that covers notifications
    // Currently fails: toast renders without aria-live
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
  it('feedback toast has a visible close button', async () => {
    render(<StylistView {...baseProps} />);

    // Switch to focus mode
    const focusBtn = screen.getByRole('button', { name: /daily meeting focus/i });
    await userEvent.click(focusBtn);

    // Trigger a toast via feedback if available
    const thumbsUpBtn = screen.queryByRole('button', { name: /thumbs up|love it/i });
    if (thumbsUpBtn) {
      await userEvent.click(thumbsUpBtn);
      // After toast appears, check for a close button
      // Currently fails: toast auto-dismisses with no close button
      const closeBtn = screen.queryByRole('button', { name: /close|dismiss/i });
      expect(closeBtn).not.toBeNull();
    }
  });

  it('toast does not vanish without user interaction (3s auto-dismiss is too fast)', async () => {
    // Use userEvent.setup with advanceTimers so fake timers don't deadlock async events
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    vi.useFakeTimers();

    render(<StylistView {...baseProps} />);

    const focusBtn = screen.getByRole('button', { name: /daily meeting focus/i });
    await user.click(focusBtn);

    const thumbsUpBtn = screen.queryByRole('button', { name: /thumbs up|love it/i });
    if (thumbsUpBtn) {
      await user.click(thumbsUpBtn);
      // Advance 3 seconds — currently the toast would disappear
      vi.advanceTimersByTime(3000);
      // The toast should still be visible after 3s without user dismissal
      const toast = screen.queryByText(/stylist trained|recalibrated/i);
      // Currently fails: toast is gone after 3s auto-dismiss
      expect(toast).toBeInTheDocument();
    }

    vi.useRealTimers();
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

  it('trip banner disappears after the user clicks dismiss', async () => {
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
      await userEvent.click(dismissBtn);
      const banner = screen.queryByText(/away day|multi.day trip|packing/i);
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
