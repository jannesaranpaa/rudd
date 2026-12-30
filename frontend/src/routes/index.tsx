/**
 * The home route (`/`). It becomes the cabinet view (#32). Until then it
 * renders only the main landmark. Visible text arrives together with
 * translations (#11), because the app never hardcodes user-facing strings.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return <main />;
}
