import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";

import { CheckInbox } from "./CheckInbox";

describe("CheckInbox", () => {
  test("says where the link went, and takes focus so it's announced", () => {
    render(<CheckInbox email="jane@example.com" onResend={vi.fn()} onStartOver={vi.fn()} />);
    const heading = screen.getByRole("heading", { name: "Check your email" });
    expect(heading).toHaveFocus();
    expect(screen.getByText(/We sent a link to jane@example\.com\./)).toBeInTheDocument();
  });

  test("offers a new link and a different address", async () => {
    const onResend = vi.fn().mockResolvedValue(undefined);
    const onStartOver = vi.fn();
    render(<CheckInbox email="jane@example.com" onResend={onResend} onStartOver={onStartOver} />);

    await userEvent.click(screen.getByRole("button", { name: "Send a new link" }));
    expect(onResend).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Use a different address" }));
    expect(onStartOver).toHaveBeenCalledOnce();
  });
});
