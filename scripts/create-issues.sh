#!/bin/bash
set -e
REPO="ecalogero/jeeves"
TMP="/tmp/gh-iss.md"

echo "→ Creating labels..."
gh label create "ux"            --color "#0075ca" --description "User experience improvement"  --repo "$REPO" 2>/dev/null || true
gh label create "critical"      --color "#b60205" --description "Critical severity"             --repo "$REPO" 2>/dev/null || true
gh label create "high-priority" --color "#e4480b" --description "High priority"                 --repo "$REPO" 2>/dev/null || true
gh label create "medium-priority" --color "#fbca04" --description "Medium priority"             --repo "$REPO" 2>/dev/null || true
gh label create "low-priority"  --color "#c5def5" --description "Low priority"                  --repo "$REPO" 2>/dev/null || true
echo "  Labels ready."

# ─── Helper ────────────────────────────────────────────────────────────────
create_issue() {
  local title="$1" labels="$2"
  gh issue create --repo "$REPO" --title "$title" --label "$labels" --body-file "$TMP"
}

# ═══════════════════════════════════════════════════════════════════════════
# ACCESSIBILITY ISSUES
# ═══════════════════════════════════════════════════════════════════════════

# ── Issue 1 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Throughout the Wardrobe and Meeting modals, `<label>` elements are rendered as visual siblings above their inputs but are not programmatically linked via `htmlFor`/`id` pairs. Screen readers cannot associate the label with its control, so users who rely on assistive technology cannot determine what each field is for.

## Impact

**Affected users:** Screen reader users, voice-control users
**Severity:** Critical
**WCAG criterion:** 1.3.1 Info and Relationships (Level A), 2.5.3 Label in Name (Level A)

## Current Behaviour

`<label>` elements are styled visually above inputs but have no `htmlFor` attribute, and inputs have no matching `id`. The association is purely visual.

## Expected Behaviour

Every `<label>` has a `htmlFor` attribute matching the `id` of its corresponding `<input>` or `<select>`. Screen readers announce the label when the input receives focus.

## Acceptance Criteria

```gherkin
Feature: Accessible form controls in Wardrobe and Meeting modals

  Scenario: Screen reader user can identify the Item Name field
    Given the "Add Wardrobe Item" modal is open
    When a screen reader user navigates to the "Item Name" input
    Then the input is announced with the label "Item Name"
    And the label element has a htmlFor attribute matching the input's id

  Scenario: Screen reader user can identify the Location field in Add Meeting modal
    Given the "Add New Meeting" modal is open
    When a screen reader user navigates to the "Location / Destination" input
    Then the input is announced with the label "Location / Destination"
    And the label is programmatically associated via matching htmlFor and id attributes

  Scenario: All inputs in both modals have associated labels
    Given any modal form is open
    When I query all input, select, and textarea elements
    Then every field has an associated label discoverable by assistive technology
```

## Implementation Notes

Add unique `id` props to each input/select, and add matching `htmlFor` to each `<label>`. Alternatively use `aria-label` or `aria-labelledby` where a visible label is not suitable.
EOF
create_issue "[A11y][Critical] Form labels not programmatically associated with inputs" "accessibility,critical"
echo "✓ Issue 1"

# ── Issue 2 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The brand logo/title in `Navbar.tsx` uses a `<div onClick={...}>` to navigate to the Stylist tab. A `div` is not a native interactive element, so it receives no keyboard focus and is not exposed to screen readers as a control. Keyboard-only and screen reader users cannot activate the logo.

## Impact

**Affected users:** Keyboard-only users, screen reader users
**Severity:** Critical
**WCAG criterion:** 2.1.1 Keyboard (Level A), 4.1.2 Name, Role, Value (Level A)

## Current Behaviour

The logo `<div>` is not in the tab order. Pressing Tab skips it. Screen readers do not announce it as interactive.

## Expected Behaviour

The logo is a `<button>` or `<a href="/">` element that receives focus, responds to Enter/Space, and is announced with an accessible name (e.g. "Jeeves – go to Stylist").

## Acceptance Criteria

```gherkin
Feature: Keyboard navigation of the brand logo

  Scenario: Keyboard user can reach and activate the brand logo
    Given I am navigating with keyboard only
    When I press Tab to cycle through focusable elements in the navbar
    Then the brand logo area receives keyboard focus
    And pressing Enter navigates to the Stylist tab

  Scenario: Logo is exposed to screen readers as an interactive element
    Given a screen reader user is on any page
    When they query interactive elements in the header
    Then the brand logo is announced as a button or link with an accessible name

  Scenario: Logo accessible name does not rely solely on the icon
    Given the brand logo is rendered
    When I inspect its accessible name
    Then it includes the text "Jeeves" or an equivalent descriptive label
```

## Implementation Notes

Replace `<div className="... cursor-pointer" onClick={...}>` with `<button type="button" aria-label="Jeeves – go to home" onClick={...}>` or wrap in `<a href="/">`.
EOF
create_issue "[A11y][Critical] Brand logo is not keyboard-accessible (uses div instead of button)" "accessibility,critical"
echo "✓ Issue 2"

# ── Issue 3 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The "Stylist trained" feedback toast in `StylistView.tsx` is rendered via `useState` conditional rendering. It appears visually but is never announced to screen readers because the container lacks an `aria-live` region. Screen reader users who press a training button receive no confirmation that their feedback was registered.

## Impact

**Affected users:** Screen reader users
**Severity:** Critical
**WCAG criterion:** 4.1.3 Status Messages (Level AA)

## Current Behaviour

The toast renders in the DOM for 3 seconds and disappears. No live region exists, so screen readers are silent.

## Expected Behaviour

An `aria-live="polite"` region exists in the component tree at all times (even when empty). When the toast message is set, screen readers announce it automatically without the user needing to move focus.

## Acceptance Criteria

```gherkin
Feature: Screen reader announcement of training feedback

  Scenario: Screen reader user is notified when preferences are saved
    Given I am using a screen reader on the Stylist tab
    When I press a training feedback button such as "Love it"
    Then the feedback confirmation message is announced without requiring focus movement
    And the live region has aria-live="polite"

  Scenario: Live region is present before and after the toast
    Given the Stylist tab is rendered
    When no feedback has been given yet
    Then an aria-live region is present in the DOM (even if empty)
    And it is populated when feedback is submitted

  Scenario: Announcement is not suppressed when the toast auto-dismisses
    Given a feedback toast is visible
    When the 3-second timer expires and the toast hides
    Then the initial announcement has already been made and the user has heard it
```

## Implementation Notes

Create a persistent `<div aria-live="polite" aria-atomic="true" className="sr-only">` outside the conditional render, and populate its text content when `trainedFeedbackMessage` is set.
EOF
create_issue "[A11y][Critical] Feedback toast not announced to screen readers (missing aria-live)" "accessibility,critical"
echo "✓ Issue 3"

# ── Issue 4 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Navigation tab buttons in `Navbar.tsx` change colour and font weight when active, but the active state is not communicated programmatically. Screen reader users navigating the tab list have no way to know which tab is currently selected.

## Impact

**Affected users:** Screen reader users
**Severity:** Critical
**WCAG criterion:** 1.3.1 Info and Relationships (Level A), 4.1.2 Name, Role, Value (Level A)

## Current Behaviour

The active tab is visually styled (amber colour, border) but has no `aria-current` or `aria-selected` attribute. Screen readers treat all tabs identically.

## Expected Behaviour

The active tab button has `aria-current="page"`. No other tab has this attribute. Screen readers announce the active tab accordingly.

## Acceptance Criteria

```gherkin
Feature: Accessible active navigation state

  Scenario: Screen reader user can identify the currently active tab
    Given I am on the Wardrobe tab
    When I query the navigation tab buttons
    Then the Wardrobe tab button has aria-current="page"
    And no other tab button has aria-current="page"

  Scenario: aria-current updates when switching tabs
    Given I am on the Stylist tab
    When I click the Commute tab
    Then the Commute tab button has aria-current="page"
    And the Stylist tab button no longer has aria-current="page"

  Scenario: Mobile navigation also reflects active state
    Given I am viewing the mobile navigation bar
    When the active tab is "wardrobe"
    Then the Wardrobe mobile nav button has aria-current="page"
```

## Implementation Notes

Add `aria-current={activeTab === 'stylist' ? 'page' : undefined}` (and equivalent for each tab) to both the desktop and mobile nav buttons.
EOF
create_issue "[A11y][Critical] Active navigation tab missing aria-current attribute" "accessibility,critical"
echo "✓ Issue 4"

# ── Issue 5 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The close control in the "Add New Meeting" modal (`StylistView.tsx`) uses the HTML entity `&times;` as its only content with no `aria-label`. The wardrobe modal uses an `<X>` icon inside a `<button>` but also lacks an `aria-label`. Screen readers announce these buttons as "×" or nothing meaningful.

## Impact

**Affected users:** Screen reader users
**Severity:** Critical
**WCAG criterion:** 4.1.2 Name, Role, Value (Level A)

## Current Behaviour

Modal close buttons are announced as "×" (the character name) or as an unlabelled button. Users cannot determine what the button does without activating it.

## Expected Behaviour

All modal close buttons have `aria-label="Close"` and the `<X>` icon or `&times;` character is hidden from assistive technology with `aria-hidden="true"`.

## Acceptance Criteria

```gherkin
Feature: Accessible modal close controls

  Scenario: Screen reader announces the Wardrobe modal close button correctly
    Given the "Add Wardrobe Item" modal is open
    When a screen reader user navigates to the close button
    Then the button is announced as "Close"
    And pressing Enter or Space dismisses the modal

  Scenario: Screen reader announces the Meeting modal close button correctly
    Given the "Add New Meeting" modal is open
    When a screen reader user navigates to the close control
    Then the button is announced as "Close"

  Scenario: Close button icon is hidden from assistive technology
    Given any modal is open
    When I inspect the close button
    Then the decorative icon or character has aria-hidden="true"
    And the accessible name comes from aria-label="Close"
```

## Implementation Notes

Add `aria-label="Close"` to both modal close buttons and `aria-hidden="true"` to the `<X>` icon or `&times;` character.
EOF
create_issue "[A11y][Critical] Modal close buttons missing accessible labels" "accessibility,critical"
echo "✓ Issue 5"

# ── Issue 6 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The wardrobe search `<input>` in `WardrobeCatalog.tsx` has no `<label>`, `aria-label`, or `aria-labelledby`. Its only description is a `placeholder` attribute, which disappears when the user starts typing and is not reliably announced as a label by screen readers.

## Impact

**Affected users:** Screen reader users
**Severity:** Critical
**WCAG criterion:** 1.3.1 Info and Relationships (Level A), 2.4.6 Headings and Labels (Level AA)

## Current Behaviour

The search input has `placeholder="Search items, fabrics, colors..."` but no programmatic label. Screen readers may announce only "edit text" or the placeholder text (which is not a label).

## Expected Behaviour

The input has an `aria-label="Search wardrobe"` (or a visually-hidden `<label htmlFor="wardrobe-search">`). Screen readers announce the purpose of the field when it receives focus, regardless of whether a value has been typed.

## Acceptance Criteria

```gherkin
Feature: Accessible wardrobe search field

  Scenario: Screen reader user can identify the search input purpose
    Given I am on the Wardrobe tab
    When a screen reader user navigates to the search input
    Then the input is announced with an accessible label such as "Search wardrobe"
    And the label is not solely conveyed via placeholder text

  Scenario: Label is announced even after text has been entered
    Given a search term has been typed into the search field
    When a screen reader user navigates to the search input
    Then the input is still announced with its accessible label

  Scenario: Search input is discoverable by role and label
    Given I am on the Wardrobe tab
    When I query for a search input by role and name
    Then getByRole('searchbox', { name: /search wardrobe/i }) or equivalent succeeds
```

## Implementation Notes

Add `aria-label="Search wardrobe"` to the `<input>` element, or add a visually-hidden `<label>`. Optionally change `type="text"` to `type="search"` to expose the correct ARIA role.
EOF
create_issue "[A11y][Critical] Wardrobe search field has no accessible label" "accessibility,critical"
echo "✓ Issue 6"

# ── Issue 7 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The departure countdown in `CommuteMapView.tsx` is time-critical information. When it enters the alert state (≤10 minutes), the visual design changes to red, but nothing is communicated to screen reader users. There is no `aria-live` region or `role="timer"`.

## Impact

**Affected users:** Screen reader users, users with cognitive disabilities who rely on assistive technology for timely alerts
**Severity:** Critical
**WCAG criterion:** 4.1.3 Status Messages (Level AA), 2.2.1 Timing Adjustable (Level A)

## Current Behaviour

The countdown renders as static text. When it becomes urgent, the background turns red, but screen readers are not informed of the change.

## Expected Behaviour

The departure time container has `role="timer"` and `aria-live="assertive"` (or "polite" with an assertive override when in alert state). Screen readers announce the departure time and any state changes.

## Acceptance Criteria

```gherkin
Feature: Screen reader announcement of time-sensitive departure information

  Scenario: Departure countdown is announced to screen readers
    Given I am on the Commute tab
    When the departure countdown is rendered
    Then the countdown region has role="timer" and an appropriate aria-live attribute

  Scenario: Imminent departure triggers an assertive announcement
    Given the departure is 10 minutes or fewer away
    When the alert state activates
    Then the countdown region has aria-live="assertive"
    And the departure time and "Leave now" message are announced

  Scenario: Screen reader user can find the departure time without visual inspection
    Given I am a screen reader user on the Commute tab
    When I query for time-related landmarks or live regions
    Then I can locate and read the current departure countdown
```

## Implementation Notes

Wrap the departure time display in a `<div role="timer" aria-live="polite">` (switching to `aria-live="assertive"` when `minutesUntilDeparture <= 10`). Include a visually-hidden description of the state.
EOF
create_issue "[A11y][Critical] Departure countdown not announced to screen readers" "accessibility,critical"
echo "✓ Issue 7"

# ── Issue 8 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Large portions of the UI use Tailwind arbitrary-value font sizes of `text-[9px]`, `text-[10px]`, and `text-[11px]` (approximately 9–11 CSS pixels). This falls significantly below the recommended minimum of 12px for body text and affects readability for all users, particularly those with low vision who have not yet resorted to zoom.

## Impact

**Affected users:** Users with low vision, older users, users on small screens
**Severity:** Serious
**WCAG criterion:** 1.4.4 Resize Text (Level AA) — text must be resizable to 200% without loss; starting below 12px makes this worse; also relates to 1.4.12 Text Spacing (Level AA)

## Current Behaviour

Weather tag badges, formality overlays, wardrobe tile sub-labels, TfL status badges, step fare labels, and outfit card metadata all use 9–11px font sizes.

## Expected Behaviour

All text visible to users uses a minimum of `text-xs` (12px). Truly decorative or supplementary micro-labels that must remain small should use 11px minimum and have sufficient contrast.

## Acceptance Criteria

```gherkin
Feature: Minimum readable text size throughout the UI

  Scenario: Weather tag badges meet minimum text size
    Given I am on the Wardrobe tab viewing item cards
    When I inspect the computed font size of weather tag badges
    Then the font size is at least 12px

  Scenario: Formality overlay badges meet minimum text size
    Given I am viewing a wardrobe item card
    When I inspect the formality badge on the card image
    Then the computed font size is at least 11px

  Scenario: TfL status severity labels meet minimum text size
    Given I am on the Commute tab with TfL statuses loaded
    When I inspect the severity badge text in the TfL panel
    Then the font size is at least 12px

  Scenario: Outfit card metadata labels meet minimum text size
    Given I am viewing outfit suggestions in Daily Meeting Focus view
    When I inspect the "Ensemble Pieces" section heading
    Then the font size is at least 12px
```

## Implementation Notes

Audit all usages of `text-[9px]`, `text-[10px]`, `text-[11px]` and replace with `text-xs` (12px) at minimum. Use `text-[11px]` only for truly supplementary information with strong contrast.
EOF
create_issue "[A11y][Serious] Text size falls below minimum readable threshold throughout the UI" "accessibility,high-priority"
echo "✓ Issue 8"

# ── Issue 9 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Several action buttons have touch targets far below the WCAG 2.5.5 recommended 44×44px minimum. The logout button (navbar), TfL refresh button (commute), and wardrobe edit/delete icon buttons all have approximately 20–24px effective touch areas.

## Impact

**Affected users:** Mobile users, users with motor impairments, users with tremors
**Severity:** Serious
**WCAG criterion:** 2.5.5 Target Size (Level AAA, recommended); also referenced in WCAG 2.5.8 (Level AA in WCAG 2.2)

## Current Behaviour

- Logout icon button: `p-1` padding around `w-3.5 h-3.5` icon (~22px effective area)
- TfL refresh button: same dimensions
- Wardrobe edit/delete: `p-1.5` padding around `w-3.5 h-3.5` icons (~26px effective area)

## Expected Behaviour

All interactive elements have a minimum 44×44px clickable area. For small icon buttons, this can be achieved via padding or by using `min-w-[44px] min-h-[44px]` while keeping the visual icon small.

## Acceptance Criteria

```gherkin
Feature: Adequate touch target size on interactive elements

  Scenario: Logout button meets minimum touch target size
    Given I am signed in and viewing the navbar
    When I inspect the logout button's bounding box
    Then the button's clickable area is at least 44 by 44 pixels

  Scenario: TfL refresh button meets minimum touch target size
    Given I am on the Commute tab
    When I inspect the TfL status refresh button's bounding box
    Then the button's clickable area is at least 44 by 44 pixels

  Scenario: Wardrobe item edit button meets minimum touch target size
    Given I am on the Wardrobe tab with items displayed
    When I inspect an item card's edit button
    Then the button's clickable area is at least 44 by 44 pixels

  Scenario: Wardrobe item delete button meets minimum touch target size
    Given I am on the Wardrobe tab with items displayed
    When I inspect an item card's delete button
    Then the button's clickable area is at least 44 by 44 pixels
```

## Implementation Notes

Increase padding on small icon buttons: use `p-3` instead of `p-1`/`p-1.5`, or add `min-h-[44px] min-w-[44px] flex items-center justify-center`.
EOF
create_issue "[A11y][Serious] Touch targets below 44×44px minimum on action buttons" "accessibility,high-priority"
echo "✓ Issue 9"

# ── Issue 10 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

In the transport mode selector on the Commute tab, the selected mode is indicated by an amber border and amber icon background. There is no non-colour indicator (such as a "Selected" text label, checkmark, or `aria-pressed` attribute). Users with colour vision deficiencies and screen reader users cannot determine which mode is selected.

## Impact

**Affected users:** Users with colour vision deficiencies (affects ~8% of males), screen reader users
**Severity:** Serious
**WCAG criterion:** 1.4.1 Use of Colour (Level A), 4.1.2 Name, Role, Value (Level A)

## Current Behaviour

Selected mode: amber `ring-1 ring-amber-500` border and amber icon background. Deselected modes: slate background. No text or ARIA indicator of selection.

## Expected Behaviour

Selected mode shows a non-colour indicator (e.g. a visible checkmark, "Selected" text, or bold label). Buttons also carry `aria-pressed="true"` when selected.

## Acceptance Criteria

```gherkin
Feature: Non-colour indicator for selected transport mode

  Scenario: Selected transport mode is identifiable without colour perception
    Given I am on the Commute tab
    When I select the "Walk" transport mode
    Then the Walk mode card shows a visible non-colour indicator such as a checkmark or "Selected" label
    And this indicator is present regardless of colour rendering

  Scenario: Transport mode selection state is communicated via ARIA
    Given I am on the Commute tab
    When I press the "Tube" transport mode button
    Then the button has aria-pressed="true"
    And all other mode buttons have aria-pressed="false"

  Scenario: Screen reader announces which mode is currently selected
    Given I am a screen reader user on the Commute tab
    When I navigate to the transport mode buttons
    Then I can identify which mode is currently active from the button's announced state
```

## Implementation Notes

Add `aria-pressed={isSelected}` to each mode button. Add a visible `<span>` with `✓` or "Selected" text that is hidden when not selected (use `invisible` or `hidden` classes conditionally).
EOF
create_issue "[A11y][Serious] Transport mode selection uses colour only to indicate selected state" "accessibility,high-priority"
echo "✓ Issue 10"

# ── Issue 11 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The interactive Google Maps embed in `CommuteMapView.tsx` has no accessible text alternative. Users who cannot perceive or operate the map (screen readers, Maps API unavailable, keyboard-only users unable to navigate `gestureHandling="greedy"`) receive no equivalent information from the map container itself.

## Impact

**Affected users:** Screen reader users, keyboard-only users, users in environments where the Maps API is blocked
**Severity:** Serious
**WCAG criterion:** 1.1.1 Non-text Content (Level A), 2.1.1 Keyboard (Level A)

## Current Behaviour

The map `<div>` has no `aria-label`, `role`, or `aria-describedby`. The turn-by-turn steps below are a good text alternative but are not linked to the map.

## Expected Behaviour

The map container has `role="application"` and `aria-label="Interactive route map from [origin] to [destination]"`. An `aria-describedby` or adjacent landmark points screen reader users to the text itinerary as the accessible alternative.

## Acceptance Criteria

```gherkin
Feature: Accessible alternative to the interactive map

  Scenario: Map container identifies itself to assistive technology
    Given the Google Maps widget is rendered on the Commute tab
    When I inspect the map container element
    Then it has role="application"
    And it has an aria-label describing the route (e.g. "Interactive route map")

  Scenario: Screen reader user is directed to the text itinerary
    Given I am a screen reader user who cannot interact with the map
    When I encounter the map container
    Then I can navigate directly to the "Transit Itinerary" section below
    And the map has an aria-describedby pointing to the itinerary section

  Scenario: Text itinerary is a complete alternative to the map
    Given the Maps API fails to load
    When I view the Commute tab
    Then the turn-by-turn text itinerary is still visible and complete
    And the route information is fully conveyed without the map
```

## Implementation Notes

Add `role="application" aria-label={`Route map from ${homeOrigin} to ${meeting.location}`} aria-describedby="transit-itinerary"` to the map wrapper div. Add `id="transit-itinerary"` to the itinerary section heading.
EOF
create_issue "[A11y][Serious] Google Maps view has no accessible text alternative" "accessibility,high-priority"
echo "✓ Issue 11"

# ── Issue 12 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Wardrobe item cards display a small colour swatch (`w-3 h-3 rounded-full` with `style={{ backgroundColor: item.colorHex }}`) to represent the item's colour. The swatch has a `title` attribute, but `title` is unreliable on mobile and not consistently announced by screen readers. The adjacent colour name text mitigates this partially but the swatch itself carries no ARIA semantics.

## Impact

**Affected users:** Screen reader users, mobile users (title inaccessible on touch)
**Severity:** Moderate
**WCAG criterion:** 1.1.1 Non-text Content (Level A)

## Current Behaviour

The swatch `<span>` has `title={item.color}` only. No `role` or `aria-label` is present.

## Expected Behaviour

The swatch has `role="img"` and `aria-label={item.color}`. The adjacent colour name text remains visible.

## Acceptance Criteria

```gherkin
Feature: Accessible colour swatch on wardrobe item cards

  Scenario: Colour swatch is exposed to screen readers with a meaningful label
    Given I am on the Wardrobe tab viewing item cards
    When I inspect a colour swatch element
    Then the swatch has role="img"
    And it has an aria-label equal to the item's colour name

  Scenario: Colour information is not conveyed by visual colour alone
    Given a wardrobe item with colour "Charcoal Grey" is displayed
    When I view the card without perceiving colour
    Then the colour name "Charcoal Grey" is available as text adjacent to the swatch
    And the swatch has an accessible label matching that text
```

## Implementation Notes

Change the swatch `<span>` to: `<span role="img" aria-label={item.color} className="w-3 h-3 rounded-full border border-slate-300 shrink-0" style={{ backgroundColor: item.colorHex }} />`. Remove the `title` attribute (redundant once aria-label is present).
EOF
create_issue "[A11y][Moderate] Colour swatch conveys information without accessible ARIA label" "accessibility,medium-priority"
echo "✓ Issue 12"

# ── Issue 13 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The meeting carousel (Stylist tab, Daily Meeting Focus view) and the category pill row (Wardrobe tab) both use `overflow-x-auto scrollbar-none` to hide the native scrollbar. This removes the primary visual affordance indicating that content continues beyond the visible area, leaving users with no indication that scrolling is possible.

## Impact

**Affected users:** All users (discoverability), users on non-touch devices where scroll gesture is not obvious
**Severity:** Moderate
**UX principle:** Visibility of system status (Nielsen heuristic #1)

## Current Behaviour

Scrollable rows have `scrollbar-none` applied, completely hiding the scrollbar. No alternative affordance (gradient fade, arrow button, or scroll indicator) is provided.

## Expected Behaviour

An edge gradient fade or scroll arrow indicator appears when content overflows, communicating that more items are reachable via scroll.

## Acceptance Criteria

```gherkin
Feature: Visible scroll affordance on overflowing content

  Scenario: User can discover that the meeting carousel is horizontally scrollable
    Given the Stylist tab is in "Daily Meeting Focus" view
    And there are more meetings than fit in the visible container width
    When I look at the right edge of the meeting carousel
    Then a visual gradient fade or scroll arrow is visible

  Scenario: User can discover that the category pill row is scrollable
    Given I am on the Wardrobe tab
    And there are more category filter pills than fit in the visible row
    When I look at the right edge of the category row
    Then a visual gradient fade or scroll arrow indicates more content

  Scenario: Scrollable areas are keyboard-navigable
    Given a horizontally scrollable row is focused
    When I press the right arrow key
    Then focus moves to the next item or the scroll position advances
```

## Implementation Notes

Wrap each scrollable row in a relative container and add a right-edge gradient pseudo-element or absolutely-positioned fade div. Can use `after:content-[''] after:absolute after:right-0 after:inset-y-0 after:w-8 after:bg-gradient-to-l after:from-white after:to-transparent after:pointer-events-none`.
EOF
create_issue "[A11y][Moderate] Horizontally scrollable carousels hide scrollbar with no alternative affordance" "accessibility,medium-priority"
echo "✓ Issue 13"

# ── Issue 14 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The TfL status refresh button in `CommuteMapView.tsx` has a `title` attribute (`title="Refresh TfL status"`) but no `aria-label`. The `title` attribute is not reliably announced by screen readers and is completely inaccessible on touch devices where hover is not available.

## Impact

**Affected users:** Screen reader users, mobile users
**Severity:** Moderate
**WCAG criterion:** 4.1.2 Name, Role, Value (Level A)

## Current Behaviour

The button uses `title="Refresh TfL status"` as its only accessible name. Many screen readers ignore `title` in favour of content; the icon-only button may be announced as an unlabelled button.

## Expected Behaviour

The button has `aria-label="Refresh TfL status"`. The `title` attribute can remain as a tooltip supplement but should not be the sole accessible name.

## Acceptance Criteria

```gherkin
Feature: Accessible labels on icon-only action buttons

  Scenario: TfL refresh button accessible name comes from aria-label
    Given I am on the Commute tab
    When I inspect the TfL status refresh button
    Then the button has aria-label="Refresh TfL status"
    And the accessible name does not rely solely on the title attribute

  Scenario: Screen reader announces the TfL refresh button correctly
    Given I am a screen reader user on the Commute tab
    When I navigate to the TfL status refresh button
    Then the button is announced as "Refresh TfL status"

  Scenario: Refresh button is discoverable by accessible name
    Given I am on the Commute tab
    When I query for a button named "Refresh TfL status"
    Then it is found and can be activated
```

## Implementation Notes

Add `aria-label="Refresh TfL status"` to the refresh `<button>`. Apply the same fix to any other icon-only buttons missing `aria-label` (e.g. logout button — it already has `aria-label` but confirm it is correct).
EOF
create_issue "[A11y][Moderate] Icon-only buttons use title attribute instead of aria-label" "accessibility,medium-priority"
echo "✓ Issue 14"

# ═══════════════════════════════════════════════════════════════════════════
# UX ISSUES
# ═══════════════════════════════════════════════════════════════════════════

# ── Issue 15 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Clicking the trash icon on a wardrobe card in `WardrobeCatalog.tsx` immediately and permanently deletes the item with no confirmation dialog, undo toast, or grace period. A single accidental click destroys data that may have taken time to enter.

## Impact

**Affected users:** All users (data safety)
**Severity:** High
**UX principle:** Error prevention (Nielsen heuristic #5), User control and freedom (#3)

## Current Behaviour

`onDeleteItem(item.id)` is called directly on button click. The item is gone immediately with no way to recover it.

## Expected Behaviour

Clicking delete either (a) shows a confirmation dialog ("Are you sure you want to remove [item name]?") or (b) triggers a brief undo toast ("Item removed — Undo" with a 5-second window). Option (b) is preferred for a smoother experience.

## Acceptance Criteria

```gherkin
Feature: Safe deletion of wardrobe items

  Scenario: User is warned before a wardrobe item is permanently deleted
    Given I am on the Wardrobe tab with at least one item in my wardrobe
    When I click the delete button on a wardrobe item
    Then a confirmation dialog or undo toast appears
    And the item is NOT immediately removed from the list

  Scenario: User can cancel a deletion and the item is preserved
    Given a deletion confirmation dialog is showing
    When I click "Cancel"
    Then the dialog closes
    And the wardrobe item remains in the list unchanged

  Scenario: User can confirm deletion and the item is removed
    Given a deletion confirmation dialog is showing
    When I click "Delete" to confirm
    Then the dialog closes
    And the wardrobe item is removed from the list

  Scenario: Accidental delete can be undone within a grace period
    Given an undo toast appears after deleting an item
    When I click "Undo" within 5 seconds
    Then the item is restored to the wardrobe
```

## Implementation Notes

Simplest approach: add a `confirmingDeleteId` state; when delete is clicked, set it to the item's id and show an inline confirmation. On second click (confirm), call `onDeleteItem`. Alternatively, implement a 5-second undo window using `setTimeout`.
EOF
create_issue "[UX][High] Deleting a wardrobe item has no confirmation or undo" "ux,high-priority"
echo "✓ Issue 15"

# ── Issue 16 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The "Login" button in the navbar shows only a Google icon and the word "Login" with no context about what signing in enables. First-time users who have not read documentation have no reason to click it and may never discover that Google Calendar sync is available.

## Impact

**Affected users:** First-time users, users unfamiliar with the app
**Severity:** High
**UX principle:** Visibility of system status, Help and documentation (Nielsen heuristics #1, #10)

## Current Behaviour

The login button is a compact white button reading "Login" (or "Connecting...") with no tooltip or sub-label visible on touch devices. No callout on the main view explains the benefit.

## Expected Behaviour

A sub-label below the login button (e.g. "Sync Google Calendar") is always visible. Additionally, a first-visit callout or banner on the Stylist tab explains what signing in unlocks.

## Acceptance Criteria

```gherkin
Feature: Meaningful login call to action

  Scenario: Unauthenticated user sees what signing in enables
    Given I am not signed in
    When I view the navbar
    Then a visible sub-label or description near the Login button reads something like "Sync Google Calendar"
    And this information does not require hovering to see

  Scenario: First-time user is prompted with context on the Stylist tab
    Given I am a first-time user with no authentication
    When I land on the Stylist tab
    Then a callout or banner explains that signing in syncs my Google Calendar meetings
    And the callout contains or links to the Login button

  Scenario: Logged-in users do not see the sign-in callout
    Given I am signed in
    When I view the Stylist tab
    Then the sign-in callout is not visible
```

## Implementation Notes

Add `<span className="text-[10px] text-slate-400">Sync Google Calendar</span>` below the Login button. Add a dismissible `<aside>` callout in `StylistView` that is shown when `user` is null and `isCalendarSynced` is false.
EOF
create_issue "[UX][High] Login button provides no context about what signing in enables" "ux,high-priority"
echo "✓ Issue 16"

# ── Issue 17 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Each outfit card in the "Daily Meeting Focus" view of `StylistView.tsx` has two controls that do the same thing: a checkmark icon button in the card header and a full-width "Select This Outfit" / "✓ Wearing This Ensemble" button at the bottom. This creates confusion about which button to use and whether they behave differently.

## Impact

**Affected users:** All users
**Severity:** High
**UX principle:** Consistency and standards, Aesthetic and minimalist design (Nielsen heuristics #4, #8)

## Current Behaviour

The top-right `<button onClick={() => setSelectedOutfitId(outfit.id)}>` with a `<Check>` icon, and the bottom full-width button, both call `setSelectedOutfitId`. They are visually distinct but functionally identical.

## Expected Behaviour

There is exactly one selection control per outfit card: the full-width bottom button. The top icon button is removed.

## Acceptance Criteria

```gherkin
Feature: Single clear outfit selection control per card

  Scenario: Each outfit card has exactly one selection control
    Given I am viewing outfit suggestions in "Daily Meeting Focus" view
    When I inspect an outfit card
    Then there is exactly one button that selects that outfit
    And it is the full-width button at the bottom of the card

  Scenario: The top-right checkmark icon button is removed
    Given I am viewing an outfit card
    When I inspect the card header area
    Then there is no secondary checkmark icon button in the top-right corner

  Scenario: Selecting an outfit via the bottom button updates the selected state
    Given no outfit is selected
    When I click "Select This Outfit" on the second card
    Then the second card shows "✓ Wearing This Ensemble"
    And the button is the only selection mechanism on that card
```

## Implementation Notes

Remove the `<button onClick={() => setSelectedOutfitId(outfit.id)} title="Selected for today" ...>` icon button from the card header area. The bottom button already handles selection.
EOF
create_issue "[UX][High] Outfit cards have two competing selection controls for the same action" "ux,high-priority"
echo "✓ Issue 17"

# ── Issue 18 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The commute origin address in `CommuteMapView.tsx` is initialised from `commute.origin` or defaults to `'Kensington High St, London'` on every render. If the user changes their origin, navigates away, and returns, the address resets to the default. The origin is not persisted to `localStorage`.

## Impact

**Affected users:** All users who commute from a fixed location
**Severity:** High
**UX principle:** User control and freedom, Flexibility and efficiency (Nielsen heuristics #3, #7)

## Current Behaviour

`useState(commute.origin || 'Kensington High St, London')` initialises on every mount. The commute plan in `App.tsx` state does not persist the origin to `localStorage`.

## Expected Behaviour

The user's origin address is saved to `localStorage` (under a key such as `sartorial_commute_origin`) when updated and loaded on mount. The address survives page refresh and tab switching.

## Acceptance Criteria

```gherkin
Feature: Persistent commute origin address

  Scenario: User's commute origin is saved between tab switches
    Given I am on the Commute tab
    When I set my origin to "15 Clerkenwell Road, London"
    And I navigate to the Stylist tab and return to Commute
    Then my origin address is still "15 Clerkenwell Road, London"

  Scenario: Origin address survives a page reload
    Given I have set my commute origin to "15 Clerkenwell Road, London"
    When I reload the page
    Then the Commute tab shows "15 Clerkenwell Road, London" as the origin

  Scenario: Default origin is used only on first visit
    Given I have never set a commute origin
    When I visit the Commute tab for the first time
    Then a sensible default or empty state is shown
    And I am prompted to set my origin address
```

## Implementation Notes

Persist the origin in `localStorage` under `sartorial_commute_origin`. Read it in `CommuteMapView` or `App.tsx` on initialisation. Update the value in `localStorage` whenever the user saves a new origin via `handleSaveOrigin`.
EOF
create_issue "[UX][High] Commute origin address resets to default on every page load" "ux,high-priority"
echo "✓ Issue 18"

# ── Issue 19 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The "Stylist trained" feedback toast in `StylistView.tsx` auto-dismisses after 3 seconds with no manual close button. 3 seconds is too brief for many users (especially those with cognitive disabilities or slow reading speed) and there is no way to re-read the confirmation. WCAG 2.2 SC 2.2.1 requires users to be able to extend or disable timing.

## Impact

**Affected users:** Users with cognitive disabilities, slow readers, screen magnification users
**Severity:** High
**WCAG criterion:** 2.2.1 Timing Adjustable (Level A)

## Current Behaviour

`setTimeout(() => setTrainedFeedbackMessage(null), 3000)` dismisses the toast after 3 seconds. No close button is present.

## Expected Behaviour

The toast has a close (×) button allowing manual dismissal. The auto-dismiss duration is extended to at least 5 seconds. Screen reader users can hear the full announcement before dismissal.

## Acceptance Criteria

```gherkin
Feature: User-controllable feedback toast

  Scenario: User can manually dismiss the training feedback toast
    Given a "Stylist trained" toast is visible on screen
    When I press the close button on the toast
    Then the toast is immediately dismissed

  Scenario: Toast remains visible long enough for users to read
    Given I press a training feedback button
    When the toast appears
    Then it remains visible for at least 5 seconds before auto-dismissing

  Scenario: Close button on toast is keyboard-accessible
    Given the feedback toast is visible
    When I navigate to the toast close button with Tab
    Then the close button receives focus and can be activated with Enter or Space
```

## Implementation Notes

Add a close `<button>` to the toast JSX. Change the timeout from 3000ms to 5000ms. Clear the timeout when the close button is clicked. Use `useRef` to track the timeout id for cleanup.
EOF
create_issue "[UX][High] Feedback toast auto-dismisses too quickly and has no manual close button" "ux,high-priority"
echo "✓ Issue 19"

# ── Issue 20 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The Stylist navigation tab uses a `<Calendar>` icon (`lucide-react`), which is the same icon typically associated with schedules and date-pickers. The Commute tab also uses a `<Navigation>` icon. Having the Stylist tab use a calendar icon creates confusion — users may assume it leads to a calendar view rather than outfit suggestions.

## Impact

**Affected users:** First-time users, users unfamiliar with the app structure
**Severity:** Medium
**UX principle:** Match between system and the real world (Nielsen heuristic #2)

## Current Behaviour

Stylist tab: `<Calendar className="w-4 h-4" />`. The Calendar icon is not semantically related to outfit styling.

## Expected Behaviour

The Stylist tab uses an icon that communicates outfit or styling assistance, such as `<Sparkles>`, `<Shirt>`, or `<Star>`. Each tab's icon is unique and semantically meaningful.

## Acceptance Criteria

```gherkin
Feature: Meaningful and distinct navigation tab icons

  Scenario: Stylist tab icon communicates style assistance
    Given I am viewing the navigation bar
    When I look at the Stylist tab icon
    Then the icon is not a generic Calendar icon
    And the icon communicates styling, outfits, or personalisation

  Scenario: No two navigation tabs share the same icon
    Given I am viewing all navigation tabs
    When I compare their icons
    Then each tab has a unique icon that is not reused across tabs

  Scenario: Updated icon is consistent across desktop and mobile nav
    Given the Stylist icon has been updated
    When I view both the desktop navbar and the mobile bottom bar
    Then the same updated icon appears in both locations
```

## Implementation Notes

Replace `<Calendar>` on the Stylist tab with `<Sparkles>` (already imported for the logo) or import `<Shirt>` from `lucide-react`. Update both the desktop nav and mobile nav buttons.
EOF
create_issue "[UX][Medium] Stylist tab uses a Calendar icon, conflicting with its purpose" "ux,medium-priority"
echo "✓ Issue 20"

# ── Issue 21 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

In the mobile bottom navigation bar (`Navbar.tsx`), the Preferences/Trainer tab is labelled "Train" (truncated from "Preferences Trainer"). The word "Train" is strongly associated with public transport in a London-focused app, causing confusion with the Commute tab.

## Impact

**Affected users:** Mobile users, first-time users
**Severity:** Medium
**UX principle:** Match between system and the real world (Nielsen heuristic #2), Consistency and standards (#4)

## Current Behaviour

Mobile nav label for the Preferences tab: `<span>Train</span>`. Desktop label: `<span>Preferences</span>`. The two labels are inconsistent and the mobile label is ambiguous.

## Expected Behaviour

The mobile label is changed to "Prefs" or "Style" — short enough to fit, clearly communicating style preferences rather than transport.

## Acceptance Criteria

```gherkin
Feature: Unambiguous and consistent mobile navigation labels

  Scenario: Preferences tab label does not suggest transport on mobile
    Given I am viewing the app on a mobile device (screen width less than 768px)
    When I look at the bottom navigation bar
    Then the Preferences tab is NOT labelled "Train"
    And its label clearly communicates style preference adjustment (e.g. "Prefs")

  Scenario: Preferences label is semantically consistent between mobile and desktop
    Given I am toggling between mobile and desktop widths
    When I read the Preferences tab label on each
    Then both labels communicate the same feature without contradiction

  Scenario: Updated mobile label is short enough to fit without truncation
    Given I am on a narrow mobile viewport (320px wide)
    When I view the Preferences tab label in the bottom nav
    Then the label is fully visible without truncation
```

## Implementation Notes

Change `<span>Train</span>` in the mobile nav to `<span>Prefs</span>`. Consider also changing "Preferences" on desktop to "Style Prefs" or keeping "Preferences" for consistency.
EOF
create_issue "[UX][Medium] Mobile nav labels the Preferences tab as 'Train', which implies transport" "ux,medium-priority"
echo "✓ Issue 21"

# ── Issue 22 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

On first launch, `App.tsx` populates wardrobe and meetings from `SEED_WARDROBE` and `SEED_MEETINGS` seed data. New users never see empty states and may not realise they need to add their own wardrobe items or connect their calendar. The app appears fully populated, masking the need for personalisation.

## Impact

**Affected users:** First-time users
**Severity:** Medium
**UX principle:** Visibility of system status, Help and documentation (Nielsen heuristics #1, #10)

## Current Behaviour

No first-run indicator exists. Seed data is loaded silently and looks identical to real data.

## Expected Behaviour

On first visit (detected via absence of `sartorial_wardrobe` in `localStorage`), a dismissible banner informs the user: "You're viewing sample data. Add your wardrobe and sign in to get personalised suggestions."

## Acceptance Criteria

```gherkin
Feature: First-run onboarding for new users

  Scenario: New user is informed that displayed content is sample data
    Given I open Jeeves for the first time (no localStorage data exists)
    When I land on the Stylist tab
    Then I see a dismissible banner stating that the content is sample data
    And the banner prompts me to add my own items or sign in

  Scenario: Returning user does not see the onboarding banner
    Given I have previously used Jeeves and have my own wardrobe data
    When I open Jeeves
    Then no onboarding banner is displayed

  Scenario: Onboarding banner is permanently dismissed after interaction
    Given the first-run banner is visible
    When I click "Got it" or the dismiss button
    Then the banner disappears
    And it does not reappear on subsequent visits (persisted in localStorage)
```

## Implementation Notes

Detect first-run by checking `localStorage.getItem('sartorial_wardrobe') === null` at app load. Store a `sartorial_onboarded` flag in `localStorage` on dismissal.
EOF
create_issue "[UX][Medium] Seed data masks empty-state onboarding for first-time users" "ux,medium-priority"
echo "✓ Issue 22"

# ── Issue 23 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Data-dependent sections (weather card, commute route steps, TfL statuses) display inline loading text ("Loading live weather forecast...", "Calculating transit steps...") which does not occupy the same space as the eventual content. This causes visible layout shift (CLS) when real data arrives, which is disorienting and can cause users to miss content they were reading.

## Impact

**Affected users:** All users on slow connections
**Severity:** Medium
**UX principle:** Visibility of system status (Nielsen heuristic #1); also affects Google Core Web Vitals (CLS)

## Current Behaviour

Weather section: `<div className="py-4 text-center text-xs text-slate-400">Loading live weather forecast...</div>`. Commute steps: similar. Neither is sized to match the eventual content.

## Expected Behaviour

Loading states use skeleton loaders (grey animated placeholder rectangles) sized to match the final content, so layout does not shift when real data arrives.

## Acceptance Criteria

```gherkin
Feature: Stable layout during async data loading

  Scenario: Weather card shows a skeleton loader while fetching
    Given the app has just loaded and weather data has not arrived
    When the Stylist "Daily Meeting Focus" view renders
    Then a skeleton placeholder is shown in the weather card area
    And the skeleton is approximately the same size as the weather content

  Scenario: Transit itinerary shows a skeleton while route is calculated
    Given the Commute tab is calculating a route
    When I view the "Transit Itinerary" section
    Then skeleton rows are displayed in place of the actual steps
    And the layout does not shift when the steps load

  Scenario: TfL status panel shows skeletons while fetching
    Given TfL statuses are loading on the Commute tab
    When I view the "TfL Live Travel Status" panel
    Then skeleton line items are displayed
    And they are replaced by real data without shifting surrounding content
```

## Implementation Notes

Create a reusable `<Skeleton>` component (e.g. `<div className="bg-slate-200 animate-pulse rounded-xl h-4 w-full" />`). Use it in place of inline loading text in weather, itinerary, and TfL sections.
EOF
create_issue "[UX][Medium] No loading skeletons cause layout shift when async data arrives" "ux,medium-priority"
echo "✓ Issue 23"

# ── Issue 24 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The multi-day trip detection banner in `StylistView.tsx` appears whenever `detectedMultiDayTrips.length > 0` and `viewMode !== 'packing'`. Once a user has seen it and visited the packing concierge, the banner continues to appear every time they return to the Weekly Calendar view. There is no way to dismiss it.

## Impact

**Affected users:** All users with multi-day events in their calendar
**Severity:** Medium
**UX principle:** User control and freedom (Nielsen heuristic #3)

## Current Behaviour

The banner is conditionally rendered based solely on `detectedMultiDayTrips.length > 0 && viewMode !== 'packing'`. No dismissed state exists.

## Expected Behaviour

The banner has a close button. Once dismissed, the dismissed state is stored in component state (session-level) or `localStorage` (persistent). The banner does not reappear until a new trip is detected.

## Acceptance Criteria

```gherkin
Feature: Dismissible multi-day trip notification banner

  Scenario: User can dismiss the trip detection banner
    Given a multi-day trip has been detected
    And the Weekly Fashion Calendar view is active
    When I click the close (×) button on the trip banner
    Then the banner is hidden immediately

  Scenario: Dismissed banner stays hidden when switching views
    Given I have dismissed the trip banner
    When I switch to the Commute tab and return to the Stylist tab
    Then the trip banner remains hidden

  Scenario: Banner reappears for a newly detected trip after dismissal
    Given I previously dismissed the trip banner for one trip
    When a different multi-day trip is detected (new trip ID)
    Then the banner appears again for the new trip
```

## Implementation Notes

Add `dismissedTripId` to component state. Render the banner only when `detectedMultiDayTrips[0]?.id !== dismissedTripId`. Add a close button that sets `dismissedTripId`.
EOF
create_issue "[UX][Medium] Multi-day trip notification banner cannot be dismissed" "ux,medium-priority"
echo "✓ Issue 24"

# ── Issue 25 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The Stylist tab toolbar (`StylistView.tsx`) contains a "Personal Shopper" button that opens the Personal Shopper tab — the same destination as the "Personal Shopper" tab in the main navbar. This creates redundancy, clutters the toolbar (especially on smaller screens), and implies that the button does something different from the tab.

## Impact

**Affected users:** All users
**Severity:** Medium
**UX principle:** Aesthetic and minimalist design (Nielsen heuristic #8), Consistency and standards (#4)

## Current Behaviour

The Stylist toolbar includes `<button onClick={onOpenShopper}>Personal Shopper</button>` alongside "Sync Calendar" and "Add Meeting". The Personal Shopper navbar tab does the same thing.

## Expected Behaviour

The duplicate toolbar button is removed. The Personal Shopper is accessible exclusively via the navbar tab.

## Acceptance Criteria

```gherkin
Feature: Single entry point to the Personal Shopper

  Scenario: Stylist toolbar does not contain a duplicate Personal Shopper button
    Given I am on the Stylist tab
    When I inspect the action toolbar above the view mode switcher
    Then there is no "Personal Shopper" button in the toolbar

  Scenario: Personal Shopper remains accessible via the navbar tab
    Given the duplicate toolbar button has been removed
    When I want to access the Personal Shopper
    Then I can reach it by clicking the "Personal Shopper" tab in the navbar

  Scenario: Toolbar is less cluttered after removal
    Given I am on the Stylist tab on a medium-width screen
    When I view the action toolbar
    Then only "Sync Calendar" (when logged in) and "Add Meeting" are present
```

## Implementation Notes

Remove the `{onOpenShopper && (<button onClick={onOpenShopper}>Personal Shopper</button>)}` block from `StylistView.tsx`. Remove the `onOpenShopper` prop if it is no longer needed.
EOF
create_issue "[UX][Medium] 'Personal Shopper' button in Stylist toolbar duplicates the navbar tab" "ux,medium-priority"
echo "✓ Issue 25"

# ── Issue 26 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

After signing in and syncing Google Calendar, real events and seed placeholder meetings can coexist in the meeting list with no visual distinction. Users cannot tell which meetings were imported from their calendar and which are sample data, making it hard to trust and act on the displayed information.

## Impact

**Affected users:** Signed-in users who have synced Google Calendar
**Severity:** Medium
**UX principle:** Visibility of system status, Match between system and the real world (Nielsen heuristics #1, #2)

## Current Behaviour

All meeting cards look identical regardless of source. The `Meeting` type does not include a `source` field.

## Expected Behaviour

Calendar-synced meetings display a small "Google Calendar" badge or indicator. Seed meetings are either removed on sync or clearly marked as sample data.

## Acceptance Criteria

```gherkin
Feature: Visual distinction between synced and seed meeting events

  Scenario: Calendar-synced meetings display a source badge
    Given I am signed in and have synced my Google Calendar
    When I view the meeting list in the Stylist tab
    Then each meeting imported from Google Calendar shows a "Calendar" badge or icon

  Scenario: Seed placeholder meetings are identifiable or removed after sync
    Given Google Calendar sync has completed
    When I view the meeting list
    Then seed placeholder meetings are either removed or clearly labelled as sample data

  Scenario: Calendar badge is accessible to screen readers
    Given a calendar-synced meeting is displayed
    When a screen reader user navigates to that meeting card
    Then the accessible name or description includes "from Google Calendar" or equivalent
```

## Implementation Notes

Add a `source?: 'google_calendar' | 'ical' | 'manual' | 'seed'` field to the `Meeting` type. Set `source: 'google_calendar'` in `calendarService.ts` and `source: 'seed'` in `seedMeetings.ts`. Render a `<CalendarIcon>` badge on synced meetings.
EOF
create_issue "[UX][Medium] Calendar-synced meetings are indistinguishable from seed placeholder data" "ux,medium-priority"
echo "✓ Issue 26"

# ── Issue 27 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The outfit virtual try-on button in `StylistView.tsx` is labelled "Preview on You (Nano Banana)". The term "Nano Banana" is not self-explanatory and requires prior knowledge of an internal or branded name. Users on touch devices cannot access the `title` tooltip that provides additional context.

## Impact

**Affected users:** All users (discoverability), mobile users (tooltip inaccessible)
**Severity:** Medium
**UX principle:** Match between system and the real world (Nielsen heuristic #2), Help and documentation (#10)

## Current Behaviour

Button label: `"Preview on You (Nano Banana)"`. The tooltip (accessible only on hover): "Take a photo with your camera and let Nano Banana generate a photorealistic preview of you wearing this outfit".

## Expected Behaviour

The button label is self-explanatory without requiring knowledge of "Nano Banana": e.g. "AI Try-On: Preview This Outfit". The brand name can be retained in a subtle sub-label or tooltip if desired.

## Acceptance Criteria

```gherkin
Feature: Self-explanatory outfit preview button

  Scenario: User understands the try-on button without prior knowledge of "Nano Banana"
    Given I am viewing an outfit card in "Daily Meeting Focus" view
    When I look at the preview button
    Then the button's visible label describes its action without the term "Nano Banana"
    And the label could be "AI Try-On" or "Preview This Outfit" or similar

  Scenario: Button is self-explanatory on touch devices without hover
    Given I am using a touch device where hover tooltips are not available
    When I view the outfit preview button
    Then the button's visible label alone describes what will happen
    And I do not need to tap-and-hold to understand the button's purpose

  Scenario: Updated label is discoverable by accessible name query
    Given the button label has been updated
    When I query for the try-on button by role and name
    Then it is found without needing to know the term "Nano Banana"
```

## Implementation Notes

Change button text from `"Preview on You (Nano Banana)"` to `"AI Try-On: Preview This Outfit"` or similar. Optionally retain "Nano Banana" in a sub-label `<span className="text-[10px] opacity-60">Powered by Nano Banana</span>`.
EOF
create_issue "[UX][Medium] 'Preview on You (Nano Banana)' button label is not self-explanatory" "ux,medium-priority"
echo "✓ Issue 27"

# ── Issue 28 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Throughout the app, formality values stored as snake_case strings (e.g. `business_casual`, `smart_casual`) are displayed using JavaScript's `String.replace('_', ' ')`, which only replaces the first underscore. While current values happen to have only one underscore, this is a fragile pattern that will produce incorrect output if new values with multiple underscores are added.

## Impact

**Affected users:** All users (data display quality)
**Severity:** Low
**UX principle:** Error prevention (Nielsen heuristic #5)

## Current Behaviour

`item.formality.replace('_', ' ')` → `"business_casual"` becomes `"business casual"` (correct for now). But `String.prototype.replace` without a regex only replaces the first match, so `"very_business_casual"` would become `"very business_casual"`.

## Expected Behaviour

A display label lookup map is used instead of string manipulation, guaranteeing correct output for all current and future formality values.

## Acceptance Criteria

```gherkin
Feature: Reliable formality label formatting

  Scenario: All current formality values display with correct spacing and capitalisation
    Given I am viewing wardrobe items with various formality levels
    When I inspect the displayed formality labels
    Then "business_casual" is shown as "Business Casual"
    And "business_formal" is shown as "Business Formal"
    And "smart_casual" is shown as "Smart Casual"
    And "formal" is shown as "Formal"
    And "casual" is shown as "Casual"

  Scenario: Formality formatting is centralised and not duplicated
    Given formality labels appear in multiple components
    When I look for formality formatting logic
    Then it is defined in a single utility or constant (not repeated per component)

  Scenario: A new formality value displays correctly without code changes to multiple files
    Given a new formality value "business_smart_casual" is added to the type
    When it is displayed in the UI
    Then it shows the correct human-readable label from the central lookup map
```

## Implementation Notes

Create a `FORMALITY_LABELS: Record<Formality, string>` constant in `src/types/index.ts` or a utils file. Replace all `formality.replace('_', ' ')` calls with `FORMALITY_LABELS[formality]`.
EOF
create_issue "[UX][Low] Formality display uses fragile string replacement instead of a lookup map" "ux,low-priority"
echo "✓ Issue 28"

# ── Issue 29 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

Each outfit card in the "Daily Meeting Focus" view displays the section heading "Ensemble Pieces (N)" where N is `outfit.items.length`. Immediately below this heading, a grid of all N items is shown. The count is redundant — the user can count the visible items — and adds visual noise to an already dense card.

## Impact

**Affected users:** All users (visual clarity)
**Severity:** Low
**UX principle:** Aesthetic and minimalist design (Nielsen heuristic #8)

## Current Behaviour

`<h4>Ensemble Pieces ({outfit.items.length})</h4>` appears above the item grid.

## Expected Behaviour

The count is removed. The heading reads simply "Ensemble" or "What to Wear", or is removed entirely if the items grid is self-evident.

## Acceptance Criteria

```gherkin
Feature: Non-redundant outfit card information

  Scenario: Ensemble Pieces count is not shown when items are visible
    Given I am viewing an outfit card in "Daily Meeting Focus" view
    When I look at the items section heading
    Then the heading does not display a redundant item count in parentheses

  Scenario: Removing the count does not reduce information available to users
    Given the count label has been removed
    When I view the items grid
    Then I can still see all ensemble items and determine their count from the grid

  Scenario: Section heading (if kept) is concise and meaningful
    Given the ensemble section heading is present
    When I read it
    Then it is a brief label like "Ensemble" or "What to Wear" without a redundant number
```

## Implementation Notes

Change `<h4>Ensemble Pieces ({outfit.items.length})</h4>` to `<h4>Ensemble</h4>` or remove the heading if the grid is self-evident from context.
EOF
create_issue "[UX][Low] 'Ensemble Pieces (N)' count label is redundant when items are visible" "ux,low-priority"
echo "✓ Issue 29"

# ── Issue 30 ────────────────────────────────────────────────────────────────
cat > "$TMP" << 'EOF'
## Summary

The TfL Live Travel Status panel in `CommuteMapView.tsx` has `max-h-[380px] overflow-y-auto` with `scrollbar-none` applied (via the global CSS utility). Users who do not attempt to scroll will not see TfL lines below the visible fold, as there is no visual indicator that more content exists.

## Impact

**Affected users:** All users (content discoverability), keyboard-only users
**Severity:** Low
**UX principle:** Visibility of system status (Nielsen heuristic #1)

## Current Behaviour

The TfL status list clips at `380px` with no scrollbar visible and no fade or indicator at the bottom edge.

## Expected Behaviour

A bottom gradient fade is overlaid on the panel when content overflows, indicating more items below. The panel is also keyboard-scrollable when focused.

## Acceptance Criteria

```gherkin
Feature: Visible scroll affordance in the TfL status panel

  Scenario: User can discover that the TfL status list has more items below the fold
    Given I am on the Commute tab with many TfL lines loaded
    And the total list height exceeds the 380px panel height
    When I view the TfL Live Travel Status panel
    Then a visual gradient fade or scroll indicator appears at the bottom of the panel

  Scenario: TfL panel content is keyboard-scrollable
    Given the TfL status list has more items than fit in the visible area
    When I Tab to focus the TfL status panel
    And press the Down arrow key
    Then the panel scrolls to reveal more content

  Scenario: All TfL line statuses are reachable by all users
    Given the TfL status panel is rendered
    When I scroll to the bottom of the list (by any means)
    Then all loaded TfL line statuses are visible and readable
```

## Implementation Notes

Wrap the scrollable list in a relative container and add a bottom fade overlay: `<div className="absolute bottom-0 left-0 right-0 h-6 bg-gradient-to-t from-white to-transparent pointer-events-none" />`. Use `tabIndex={0}` on the scrollable container for keyboard focus.
EOF
create_issue "[UX][Low] TfL status panel hides scrollbar with no alternative affordance for overflow content" "ux,low-priority"
echo "✓ Issue 30"

echo ""
echo "✅ All 30 issues created."
rm -f "$TMP"
