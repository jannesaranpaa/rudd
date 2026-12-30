/**
 * Runs before every unit test file:
 *
 * - adds the jest-dom matchers (`toBeInTheDocument`, `toHaveAccessibleName`…)
 *   to Vitest's `expect`;
 * - unmounts everything rendered after each test. Testing Library does this
 *   automatically only when Vitest globals are on, and ours are off (explicit
 *   imports), so without it components from earlier tests stay in the DOM.
 */
import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});
