# Design direction

**Source:** Extracted from existing app code

**Character:** A calm, practical retail tool. Clear text, quiet surfaces, and direct actions keep inventory work focused.

**Tokens:** Use `src/constants/theme.ts` as the source for colors, spacing, radii, and the type scale. Do not copy token values into screens.

## Build mandate

Keep screens easy to scan and comfortable to use on a phone. Use a clear title, short supporting copy, grouped cards, and one obvious primary action. Keep the existing light and dark themes equally complete.

## Component and usage rules

Use the shared `Button`, `AppTextInput`, and `AppBottomSheet` components where they fit. Use native actions for navigation and actions. Use the existing icon set for supporting marks and label every icon only control for accessibility.

Group related fields inside card surfaces. Use concise section labels, visible field labels, and clear state text. Prefer compact cards over wide tables on narrow screens. Keep feedback beside the action or content it describes.

## Responsive behavior

Start with the narrow phone layout. Keep touch targets comfortable, keep forms inside the available width, and use virtualized lists for long collections. Avoid horizontal scrolling for editable product data.

## Do and do not

Use the current colors, spacing, system type, and component shapes. Keep copy specific and plain. Pair status colors with labels or icons.

Do not add another color system, decorative imagery, or motion that slows frequent inventory work. Do not show generated values as editable fields.