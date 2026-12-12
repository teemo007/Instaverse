// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { stubMatchMedia } from "../../../test/renderWithStore";
import Composer from "./Composer";

beforeAll(stubMatchMedia);
afterEach(cleanup);

const setup = () => {
  const onSend = vi.fn();
  render(<Composer onSend={onSend} />);
  const input = screen.getByRole("textbox", { name: "Message" });
  const type = (value: string) => fireEvent.change(input, { target: { value } });
  return { onSend, input, type, send: () => screen.getByRole("button", { name: "Send" }) };
};

describe("Composer", () => {
  it("sends trimmed text on Enter and clears the field", () => {
    const { onSend, input, type } = setup();
    type("  hi there \n");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("hi there");
    expect(input).toHaveValue("");
  });

  it("keeps Shift+Enter and input-method Enter for the text", () => {
    const { onSend, input, type } = setup();
    type("hi");
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("does not send blank text", () => {
    const { onSend, input, type, send } = setup();
    type("   \n ");
    expect(send()).toBeDisabled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("counts code points near the limit and blocks longer messages", () => {
    const { type, send } = setup();
    type("a".repeat(1800));
    expect(screen.queryByText(/\/2000/)).toBeNull();

    type("😀".repeat(1801));
    expect(screen.getByText("1801/2000")).toBeInTheDocument();
    expect(send()).toBeEnabled();

    type("😀".repeat(2001));
    expect(screen.getByText("2001/2000")).toBeInTheDocument();
    expect(send()).toBeDisabled();
  });
});
