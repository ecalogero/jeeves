/**
 * WardrobeCatalog tests
 *
 * Covers issues:
 *   #1  Form inputs missing associated labels (no htmlFor)
 *   #5  Modal close button missing accessible label
 *   #6  Search input missing accessible label
 *   #9  Edit/delete icon buttons below 44px touch target
 *   #12 Colour swatch text alternative only in title attribute
 *   #15 Delete has no confirmation dialog
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WardrobeCatalog } from '../../components/WardrobeCatalog';
import { mockWardrobe, mockWardrobeItem } from '../mocks/fixtures';

const baseProps = {
  wardrobe: mockWardrobe,
  onAddItem: vi.fn(),
  onUpdateItem: vi.fn(),
  onDeleteItem: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── Issue #6: Search input label ────────────────────────────────────────────

describe('Issue #6 – Search input accessible label', () => {
  it('search input has an accessible label (aria-label or associated <label>)', () => {
    render(<WardrobeCatalog {...baseProps} />);
    // Currently fails: input has placeholder but no accessible label
    const searchInput = screen.queryByRole('searchbox') ??
      screen.queryByRole('textbox', { name: /search/i });
    expect(searchInput).not.toBeNull();
  });

  it('search input can be located by accessible name', () => {
    render(<WardrobeCatalog {...baseProps} />);
    // Should be findable via label text, not just placeholder
    const searchInput = screen.queryByLabelText(/search/i);
    expect(searchInput).not.toBeNull();
  });
});

// ─── Issue #5: Modal close button label ──────────────────────────────────────

describe('Issue #5 – Modal close button accessible label', () => {
  it('modal close button has an aria-label when modal is open', async () => {
    render(<WardrobeCatalog {...baseProps} />);
    const addBtn = screen.getByRole('button', { name: /add wardrobe item/i });
    await userEvent.click(addBtn);

    // Currently fails: X button has no aria-label
    const closeBtn = screen.queryByRole('button', { name: /close|dismiss/i });
    expect(closeBtn).not.toBeNull();
  });

  it('modal close button is not just an unlabelled icon', async () => {
    render(<WardrobeCatalog {...baseProps} />);
    await userEvent.click(screen.getByRole('button', { name: /add wardrobe item/i }));

    // All buttons in the modal header should have accessible names
    const dialog = screen.queryByRole('dialog') ??
      document.querySelector('[role="dialog"]') ??
      document.querySelector('.fixed.inset-0');
    if (dialog) {
      const buttons = within(dialog as HTMLElement).getAllByRole('button');
      buttons.forEach(btn => {
        const name =
          btn.getAttribute('aria-label') ||
          btn.textContent?.trim() ||
          btn.getAttribute('title');
        expect(name).toBeTruthy();
      });
    }
  });
});

// ─── Issue #1: Form inputs associated labels ──────────────────────────────────

describe('Issue #1 – Form input labels', () => {
  it('Item Name input is associated with a <label> via htmlFor', async () => {
    render(<WardrobeCatalog {...baseProps} />);
    await userEvent.click(screen.getByRole('button', { name: /add wardrobe item/i }));

    // Currently fails: labels use <label> without htmlFor attribute
    const nameInput = screen.queryByLabelText(/item name/i);
    expect(nameInput).not.toBeNull();
  });

  it('Category select is associated with a <label>', async () => {
    render(<WardrobeCatalog {...baseProps} />);
    await userEvent.click(screen.getByRole('button', { name: /add wardrobe item/i }));

    const categorySelect = screen.queryByLabelText(/category/i);
    expect(categorySelect).not.toBeNull();
  });

  it('all required form inputs have programmatically associated labels', async () => {
    render(<WardrobeCatalog {...baseProps} />);
    await userEvent.click(screen.getByRole('button', { name: /add wardrobe item/i }));

    // Find form controls inside the modal only (not the search input outside)
    const modal = document.querySelector('form');
    expect(modal).not.toBeNull();
    const inputs = modal!.querySelectorAll('input, select, textarea');
    inputs.forEach(input => {
      const id = input.getAttribute('id');
      if (!id) {
        // No id means no <label htmlFor="..."> can point to it
        const ariaLabel = input.getAttribute('aria-label');
        const ariaLabelledBy = input.getAttribute('aria-labelledby');
        expect(ariaLabel || ariaLabelledBy).toBeTruthy();
      }
    });
  });
});

// ─── Issue #9: Edit/delete touch targets ─────────────────────────────────────

describe('Issue #9 – Edit and delete button touch targets', () => {
  it('edit button has sufficient padding for a 44px touch target', () => {
    render(<WardrobeCatalog {...baseProps} />);
    const editBtn = screen.getAllByRole('button', { name: /edit/i })[0];
    const style = window.getComputedStyle(editBtn);
    // Currently fails: buttons use p-1.5 (6px each side → ~24px)
    // Target: p-2.5 (10px each side → ~44px)
    const paddingTop = parseInt(style.paddingTop || '0');
    const paddingLeft = parseInt(style.paddingLeft || '0');
    expect(paddingTop).toBeGreaterThanOrEqual(10);
    expect(paddingLeft).toBeGreaterThanOrEqual(10);
  });

  it('delete button has sufficient padding for a 44px touch target', () => {
    render(<WardrobeCatalog {...baseProps} />);
    const deleteBtn = screen.getAllByRole('button', { name: /delete/i })[0];
    const style = window.getComputedStyle(deleteBtn);
    const paddingTop = parseInt(style.paddingTop || '0');
    const paddingLeft = parseInt(style.paddingLeft || '0');
    expect(paddingTop).toBeGreaterThanOrEqual(10);
    expect(paddingLeft).toBeGreaterThanOrEqual(10);
  });
});

// ─── Issue #12: Colour swatch text alternative ───────────────────────────────

describe('Issue #12 – Colour swatch accessible text', () => {
  it('colour swatch has visible text or aria-label (not only title attribute)', () => {
    render(<WardrobeCatalog {...baseProps} />);
    // Find colour swatch — currently a <span> with style and title only
    // title attributes are not reliably accessible on touch devices
    const cards = document.querySelectorAll('[class*="rounded-2xl"]');
    cards.forEach(card => {
      const swatches = card.querySelectorAll('span[style*="background"]');
      swatches.forEach(swatch => {
        const title = swatch.getAttribute('title');
        const ariaLabel = swatch.getAttribute('aria-label');
        const ariaLabelledBy = swatch.getAttribute('aria-labelledby');
        // Currently fails: only has title, not aria-label
        expect(ariaLabel || ariaLabelledBy || swatch.textContent?.trim()).toBeTruthy();
        // And specifically should NOT rely solely on title
        if (!ariaLabel && !ariaLabelledBy && !swatch.textContent?.trim()) {
          expect(title).toBeFalsy(); // flag: title-only isn't accessible
        }
      });
    });
  });

  it('colour name text is rendered adjacent to the swatch as visible text', () => {
    render(<WardrobeCatalog {...baseProps} />);
    // The color name should appear as visible text, not just as a tooltip
    const colorText = screen.queryByText(mockWardrobeItem.color);
    expect(colorText).toBeInTheDocument();
  });
});

// ─── Issue #15: Delete confirmation ──────────────────────────────────────────

describe('Issue #15 – Delete confirmation dialog', () => {
  it('clicking delete does not immediately call onDeleteItem', async () => {
    const onDeleteItem = vi.fn();
    render(<WardrobeCatalog {...baseProps} onDeleteItem={onDeleteItem} />);
    const deleteBtn = screen.getAllByRole('button', { name: /delete/i })[0];
    await userEvent.click(deleteBtn);
    // Currently fails: onDeleteItem is called immediately with no confirmation
    expect(onDeleteItem).not.toHaveBeenCalled();
  });

  it('a confirmation dialog or prompt appears before deletion', async () => {
    render(<WardrobeCatalog {...baseProps} />);
    const deleteBtn = screen.getAllByRole('button', { name: /delete/i })[0];
    await userEvent.click(deleteBtn);
    // Should show a confirmation modal or alert dialog
    const confirmDialog =
      screen.queryByRole('alertdialog') ??
      screen.queryByRole('dialog', { name: /confirm|delete|remove/i }) ??
      screen.queryByText(/are you sure|confirm deletion/i);
    expect(confirmDialog).toBeInTheDocument();
  });

  it('deletion is cancelled if user dismisses the confirmation', async () => {
    const onDeleteItem = vi.fn();
    render(<WardrobeCatalog {...baseProps} onDeleteItem={onDeleteItem} />);
    const deleteBtn = screen.getAllByRole('button', { name: /delete/i })[0];
    await userEvent.click(deleteBtn);
    const cancelBtn = screen.queryByRole('button', { name: /cancel|keep|no/i });
    if (cancelBtn) {
      await userEvent.click(cancelBtn);
    }
    expect(onDeleteItem).not.toHaveBeenCalled();
  });
});
