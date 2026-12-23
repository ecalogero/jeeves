/**
 * Automated axe-core accessibility scans
 *
 * Runs jest-axe against each major view to catch WCAG 2.1 AA violations
 * beyond what manual tests cover. Each scan will fail until all structural
 * violations in the component are resolved.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { axe } from 'jest-axe';
import { WardrobeCatalog } from '../../components/WardrobeCatalog';
import { Navbar } from '../../components/Navbar';
import {
  mockWardrobe,
  mockMeeting,
  mockMeetings,
  mockOutfits,
  mockPreferences,
  mockWeather,
} from '../mocks/fixtures';

vi.mock('../../utils/tflService', () => ({
  fetchTfLLineStatuses: vi.fn().mockResolvedValue([]),
}));

vi.mock('../../utils/weeklyPlanEngine', () => ({
  buildWeeklyFashionPlan: () => ({ days: [], summary: {} }),
}));

vi.mock('../../utils/packingEngine', () => ({
  detectMultiDayEvents: () => [],
}));

vi.mock('../../components/WeeklyCalendarView', () => ({
  WeeklyCalendarView: () => React.createElement('div', { 'data-testid': 'weekly-calendar' }),
}));

vi.mock('../../components/OutfitPreviewModal', () => ({
  OutfitPreviewModal: () => null,
}));

vi.mock('../../components/PackingListView', () => ({
  PackingListView: () => React.createElement('div', { 'data-testid': 'packing-list' }),
}));

// ─── Navbar ───────────────────────────────────────────────────────────────────

describe('axe: Navbar', () => {
  it('has no automatically detectable axe violations (unauthenticated)', async () => {
    const { container } = render(
      <Navbar
        activeTab="stylist"
        setActiveTab={vi.fn()}
        wardrobeCount={5}
        user={null}
        onLogin={vi.fn()}
        onLogout={vi.fn()}
        isLoggingIn={false}
        signInError={null}
        trainingIterations={0}
      />,
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('has no axe violations when a user is logged in', async () => {
    const mockUser = {
      displayName: 'Test User',
      email: 'test@example.com',
      photoURL: null,
    } as any;
    const { container } = render(
      <Navbar
        activeTab="wardrobe"
        setActiveTab={vi.fn()}
        wardrobeCount={5}
        user={mockUser}
        onLogin={vi.fn()}
        onLogout={vi.fn()}
        isLoggingIn={false}
        signInError={null}
        trainingIterations={3}
      />,
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});

// ─── WardrobeCatalog ──────────────────────────────────────────────────────────

describe('axe: WardrobeCatalog', () => {
  it('has no automatically detectable axe violations (catalog view)', async () => {
    const { container } = render(
      <WardrobeCatalog
        wardrobe={mockWardrobe}
        onAddItem={vi.fn()}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
      />,
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('has no axe violations when the add item modal is open', async () => {
    const { container } = render(
      <WardrobeCatalog
        wardrobe={mockWardrobe}
        onAddItem={vi.fn()}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
      />,
    );
    // Open the modal — axe will also scan modal markup
    const addBtn = container.querySelector('button');
    addBtn?.click();
    // Let React commit
    await new Promise(r => setTimeout(r, 0));
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it('has no axe violations with an empty wardrobe', async () => {
    const { container } = render(
      <WardrobeCatalog
        wardrobe={[]}
        onAddItem={vi.fn()}
        onUpdateItem={vi.fn()}
        onDeleteItem={vi.fn()}
      />,
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});

// ─── StylistView ─────────────────────────────────────────────────────────────

describe('axe: StylistView', () => {
  it('has no automatically detectable axe violations', async () => {
    // Dynamic import to avoid issues with mocking order
    const { StylistView } = await import('../../components/StylistView');
    const { container } = render(
      <StylistView
        meetings={mockMeetings}
        selectedMeeting={mockMeeting}
        onSelectMeeting={vi.fn()}
        weather={mockWeather}
        outfits={mockOutfits}
        wardrobe={mockWardrobe}
        onTrainPreference={vi.fn()}
        onOpenCommute={vi.fn()}
        onOpenShopper={vi.fn()}
        onAddNewMeeting={vi.fn()}
        userPreferences={mockPreferences}
        isCalendarSynced={false}
        onSyncCalendar={vi.fn()}
      />,
    );
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
