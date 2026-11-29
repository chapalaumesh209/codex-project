---
name: "OnboardFlow"
description: "A clear enterprise workspace for policy-governed onboarding operations."
colors:
  primary: "#635bff"
  primary-light: "#f2f0ff"
  primary-hover: "#5148de"
  link: "#5145d6"
  bg: "#fff"
  canvas: "#f8f9fb"
  text: "#202936"
  muted: "#626b79"
  border: "#e5e7eb"
  control-border: "#d9dde5"
  secondary-border: "#dce0e6"
  secondary-text: "#354052"
  secondary-hover-border: "#bac0ca"
  table-head: "#fbfbfd"
  table-row-border: "#eef0f4"
  table-row-hover: "#fdfdff"
  nav-hover: "#f6f6fa"
  nav-hover-text: "#313948"
  nav-selected-text: "#5748df"
  focus: "#aaa5ff"
  success: "#147d56"
  success-surface: "#eaf7f0"
  warning: "#925100"
  warning-surface: "#fff5e5"
  error: "#b42335"
  error-surface: "#ffedf0"
  neutral-surface: "#f0f1f5"
  neutral-text: "#535b6c"
  impact-surface: "#f6f4ff"
  impact-border: "#dcd7fc"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "3rem"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "-.035em"
  headline:
    fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "1.75rem"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-.025em"
  title:
    fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "1rem"
    fontWeight: 650
    letterSpacing: "-.01em"
  body:
    fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: ".9375rem"
    lineHeight: 1.6
  label:
    fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: ".875rem"
    fontWeight: 550
    lineHeight: 1.4
  metadata:
    fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: ".8125rem"
    lineHeight: 1.5
  metric:
    fontFamily: "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif"
    fontSize: "1.875rem"
    fontWeight: 650
    letterSpacing: "-.03em"
rounded:
  chip: "4px"
  navigation: "5px"
  control: "6px"
  surface: "8px"
spacing:
  tight: "4px"
  small: "8px"
  compact: "12px"
  medium: "16px"
  panel: "20px"
  panel-title: "22px"
  section: "24px"
  spacious: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.bg}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.secondary-text}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
  button-secondary-hover:
    backgroundColor: "{colors.canvas}"
  input:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
  navigation-item:
    textColor: "{colors.muted}"
    rounded: "{rounded.navigation}"
    padding: "9px 12px"
  navigation-item-selected:
    backgroundColor: "{colors.primary-light}"
    textColor: "{colors.nav-selected-text}"
  status-good:
    backgroundColor: "{colors.success-surface}"
    textColor: "{colors.success}"
    rounded: "{rounded.chip}"
    padding: "3px 7px"
  status-warn:
    backgroundColor: "{colors.warning-surface}"
    textColor: "{colors.warning}"
    rounded: "{rounded.chip}"
    padding: "3px 7px"
  status-bad:
    backgroundColor: "{colors.error-surface}"
    textColor: "{colors.error}"
    rounded: "{rounded.chip}"
    padding: "3px 7px"
  panel:
    backgroundColor: "{colors.bg}"
    rounded: "{rounded.surface}"
  setup-progress:
    backgroundColor: "{colors.primary}"
    height: "5px"
    width: "70px"
  impact-preview:
    backgroundColor: "{colors.impact-surface}"
    rounded: "{rounded.control}"
    padding: "20px"
---

# Design System: OnboardFlow

## Overview

**Creative North Star: "Clear operational state"**

OnboardFlow is a restrained enterprise operations workspace. White surfaces sit on an off-white canvas; compact tables, clear labels and a single indigo accent support scanning real profiles, progress and execution status. This phrase describes the user's fixed visual brief rather than an additional creative concept.

The visual language is practical and quiet. Use familiar controls, explicit text and visible keyboard focus. Keep automated setup, overall onboarding and outstanding formalities distinct so a successful internal operation does not imply every obligation is complete. Decorative gradients, imagery and unnecessary motion are outside the confirmed brief; the functional loading indicator is a narrow exception and respects reduced-motion preferences.

**Key Characteristics:**
- Compact, legible enterprise surfaces.
- Indigo actions and selected states on white and off-white.
- Textual status supported by semantic color.
- Responsive layouts that preserve profile, progress and status visibility.
- Concrete impact previews before persisted reconciliation.

## Colors

The palette combines a clear indigo primary with cool neutral surfaces and restrained functional status colors. Frontmatter preserves the implemented CSS values and owns their exact definitions.

### Primary
- **Operational Indigo** (`primary`): primary execution actions and progress fills.
- **Pale Indigo** (`primary-light`): selected navigation, file controls and contextual resource surfaces.
- **Hover Indigo** (`primary-hover`): primary-button hover background.
- **Link Indigo** (`link`): contextual navigation such as workflow history.
- **Selected Indigo Text** (`nav-selected-text`): selected navigation labels.
- **Focus Lavender** (`focus`): the shared keyboard focus outline.
- **Impact Lavender** (`impact-surface`, `impact-border`): the pre-save impact preview.

### Neutral
- **White Surface** (`bg`): sidebar, header, panels, fields and secondary buttons.
- **Cool Canvas** (`canvas`): page background and low-emphasis inserts.
- **Ink** (`text`): primary content.
- **Slate** (`muted`): supporting text and metadata.
- **Quiet Divider** (`border`): panel edges and major separators.
- **Control Stroke** (`control-border`): field boundaries.
- **Secondary Control** (`secondary-border`, `secondary-text`, `secondary-hover-border`): secondary-button stroke, label and hover stroke.
- **Table Neutral** (`table-head`, `table-row-border`, `table-row-hover`): compact table header, row separator and row hover.
- **Navigation Neutral** (`nav-hover`, `nav-hover-text`): hover background and label.
- **Neutral Status** (`neutral-surface`, `neutral-text`): statuses without a mapped success, warning or error treatment.

Semantic status colors are functional signals rather than extra brand accents: **Completion Green** (`success`, `success-surface`), **Attention Amber** (`warning`, `warning-surface`) and **Error Red** (`error`, `error-surface`). A label carries the precise meaning; green is not a universal assertion of external verification.

**The Explicit State Rule.** Pair status color with a readable status label; preserve the distinction between internal execution and outstanding formalities.

## Typography

**Display and Body Font:** Inter, followed by the implemented system sans-serif stack. Inter is preferred but is not bundled or loaded by the current root layout, so the local system fallback can render the interface.

**Character:** A single professional sans-serif family keeps dense operational content consistent. Moderate semibold headings establish hierarchy without oversized display typography in the workspace. The root size is sixteen pixels; ordinary paragraphs, controls, tables and metadata use the smaller role sizes in frontmatter.

### Hierarchy
- **Display:** the larger authentication-story heading; not the default workspace page title. It reduces at the intermediate breakpoint.
- **Headline:** workspace page headings, with a smaller narrow-screen treatment.
- **Title:** panel headings. Subsection headings are slightly smaller.
- **Body:** explanatory paragraphs with a relaxed line height.
- **Label:** fields, buttons and table content; table headers and status chips use smaller text.
- **Metadata:** dates, supporting descriptions and notices; dense tables and chips step down further where implemented.
- **Metric:** primary dashboard counts; metric and progress numerals use tabular figures.

**The Operational Hierarchy Rule.** Reserve large numeric emphasis for measured counts; keep ordinary workspace titles compact and supporting labels subordinate.

## Layout

The desktop shell uses a fixed sidebar (224px) and a header (68px), with the content offset by the sidebar width. The optional collapsed sidebar is narrower (68px). Main content uses padding of 28px at the top and 32px horizontally, with 40px below. The default content cap is 1600px; the wide-screen rule above 1600px uses a centered 1500px cap. This supersedes the provisional seed's single max-width claim.

At widths up to 1250px, the sidebar becomes 210px and main padding becomes 24px. The overview uses a flexible primary column and a bounded side column; primary and secondary layout columns collapse at 1050px. Forms use two equal columns until the narrow-screen breakpoint. Repeated gaps and surface padding follow the frontmatter spacing scale, with panel title padding of 20px vertically and 22px horizontally.

At 760px and below, the sidebar becomes a normal-flow brand row with horizontally scrollable navigation; the workspace offset is removed. The topbar becomes 54px high and main content uses 24px by 20px padding. Page headers stack and action groups wrap. Metrics remain a compact two-column grid with subordinate notes hidden. Forms become one column, tabs scroll horizontally, and impact-preview lists use one column.

Profile tables retain Profile, Setup progress and Status as their three visible priority columns on narrow screens; role/category and source are hidden. Their fixed width allocation is 45%, 20% and 35%. Header labels may wrap. Profile names and status text wrap within their cells, while the progress bar shortens. Other data tables retain an internal horizontal scroll region rather than widening the page. The execution feed has an internal height bound (690px desktop, 620px narrow) and a persistent history link.

The source was inspected for this handoff. Route-by-route rendered appearance is not asserted by this document; visual verification remains the responsibility of the current review evidence.

## Elevation & Depth

The implemented interface is flat: no box-shadow vocabulary is defined. White surfaces, the off-white canvas, thin borders and small tonal fills establish separation. Indigo-tinted information areas identify context without floating above the page. Focus outlines communicate keyboard location rather than elevation.

**The Flat Surface Rule.** Use borders and tonal separation for hierarchy; do not add decorative shadows, gradients or floating layers to ordinary panels.

## Shapes

Surfaces use gently rounded corners, controls a slightly tighter curve, and status chips compact rectangular rounding. Frontmatter owns the recurring radii. Borders are thin and cool neutral. Avatars and small execution-status markers may be circular; initials blocks stay compact and modestly rounded. These utility silhouettes do not introduce a decorative illustration system.

## Components

### Buttons
Direct and familiar. Primary buttons use Operational Indigo with white labels; secondary buttons use a white surface, muted ink and a visible neutral stroke. Both use compact padding, a minimum height (40px), and the shared control radius. Small table actions reduce to a 32px minimum height. Use icon-and-label combinations where present; do not replace meaningful actions with unexplained symbols.

Primary hover deepens the indigo. Secondary hover uses the canvas background and a stronger border. Shared keyboard focus is an offset outline (3px outline, 3px offset). Disabled controls reduce opacity to 0.6 and use the wait cursor while requests are active. State changes are immediate.

### Chips
Small, text-first status labels. Use semantic foreground/surface pairs and the chip radius. Labels may wrap; narrow profile tables retain readable status text inside their allocated column. Neutral chips carry unmapped states. The displayed state must describe the stored result, including any qualification such as unverified processing.

### Cards / Containers
White, bordered surfaces with the surface radius and no shadows. Panel titles use a compact heading, optional supporting sentence and aligned contextual action. Form panels use 24px padding on desktop and 20px on narrow screens. Metric cards emphasize a stored count and subordinate explanatory text; the narrow presentation compresses the card rather than dropping the count.

### Inputs / Fields
White fields with the Control Stroke, the control radius, a minimum height (42px), and compact internal padding. Labels remain above fields, with an 8px label-to-control gap and 20px separation below the complete labeled field. Placeholder text is muted and does not replace a label. Textareas resize vertically. Select indicators are simple inline vector chevrons. Focus uses the common visible outline. Errors use an explicit alert with an error treatment rather than an invented field animation.

### Navigation
Desktop navigation pairs small line icons with readable labels. Selected destinations use Pale Indigo and semibold Selected Indigo Text; hover uses neutral tonal separation. The shared focus outline and current-page semantics remain available. The narrow layout preserves labels in a horizontal scroll row instead of a fixed off-canvas drawer. Detail tabs use an indigo underline and horizontally scroll when needed.

### Profile Tables & Progress
Compact semantic tables use a pale header, fine row separators and a very light row-hover fill. Profile names lead, with identifiers directly below; secondary descriptions stay subordinate. Progress combines a thin indigo bar and an explicit percentage with tabular numerals. Keep profile identity, progress and status visible together in the narrow table. The sidecar captures the primitive and table appearance without implying a live backend.

### Impact Preview & Reconciliation
The signature interaction begins with editable profile fields and a **Preview changes** action. Show the concrete affected operations in a quiet lavender container before replacing the action with **Save and reconcile**. Editing a field invalidates the preview. After save, reflect the persisted revision and reconciled records; document lists preserve version labels and previous versions. The scoped self-service portal has its own direct-save path, so do not impose the administrator preview flow on every form.

### Motion
Keep layout, hover, focus, save feedback and progress changes immediate and static. The sole implemented animation is a functional loading spinner (1s, linear, infinite); it signals pending work and stops under `prefers-reduced-motion: reduce`. Do not extend it into decorative motion or animated page transitions.

## Do's and Don'ts

### Do:
- **Do** use white surfaces and the off-white canvas with indigo reserved for actions, selection and progress.
- **Do** keep profile identity, progress and readable status together on narrow screens.
- **Do** pair semantic color with the precise stored status label.
- **Do** keep automated setup and remaining formalities visibly distinct.
- **Do** use compact controls, explicit field labels and visible keyboard focus.
- **Do** preview administrator edit impacts and display persisted reconciliation and document versions.
- **Do** bound long execution feeds and preserve access to full history.
- **Do** respect reduced-motion preferences for the functional loading indicator.

### Don't:
- **Don't** add gradients, decorative imagery, unnecessary animation or decorative shadows.
- **Don't** turn an internal completion state into a claim of external provisioning or verification.
- **Don't** hide profile status on narrow screens or force ordinary profile tables to widen the page.
- **Don't** use color alone to communicate success, warning or failure.
- **Don't** claim Inter is bundled or a route was visually verified without evidence.
- **Don't** treat an implementation mismatch as an approved design-system pattern.
