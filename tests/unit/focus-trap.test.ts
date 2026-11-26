import { afterEach, describe, expect, it, vi } from "vitest";
import { trapTabKey } from "@/lib/focus-trap";

function fakeButton() {
  return {
    offsetParent: {},
    focus: vi.fn(),
  } as unknown as HTMLElement;
}

function fakeContainer(elements: HTMLElement[]) {
  return {
    querySelectorAll: () => elements,
    focus: vi.fn(),
  } as unknown as HTMLElement;
}

function tabEvent(shiftKey: boolean) {
  return {
    key: "Tab",
    shiftKey,
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("trapTabKey", () => {
  it("wraps forward from the last element to the first", () => {
    const first = fakeButton();
    const last = fakeButton();
    const container = fakeContainer([first, last]);
    vi.stubGlobal("document", { activeElement: last });
    const event = tabEvent(false);

    trapTabKey(container, event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(first.focus).toHaveBeenCalledOnce();
  });

  it("wraps backward from the first element to the last", () => {
    const first = fakeButton();
    const last = fakeButton();
    const container = fakeContainer([first, last]);
    vi.stubGlobal("document", { activeElement: first });
    const event = tabEvent(true);

    trapTabKey(container, event);

    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(last.focus).toHaveBeenCalledOnce();
  });

  it("leaves middle tab navigation alone and ignores other keys", () => {
    const first = fakeButton();
    const middle = fakeButton();
    const last = fakeButton();
    const container = fakeContainer([first, middle, last]);
    vi.stubGlobal("document", { activeElement: middle });

    const tab = tabEvent(false);
    trapTabKey(container, tab);
    expect(tab.preventDefault).not.toHaveBeenCalled();

    const escape = { key: "Escape", preventDefault: vi.fn() } as unknown as KeyboardEvent;
    trapTabKey(container, escape);
    expect(escape.preventDefault).not.toHaveBeenCalled();
  });
});
