// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import UserAvatar from "./UserAvatar";

afterEach(cleanup);

const photo = "https://ik.imagekit.io/test/instaverse/avatars/u1/me.webp";

describe("UserAvatar", () => {
  it("shows the first letter when there is no photo", () => {
    const { container } = render(<UserAvatar username="sora" size={32} />);
    expect(container.textContent).toBe("s");
    expect(container.querySelector("img")).toBeNull();
  });

  it("asks ImageKit for a square photo at twice the displayed size", () => {
    const { container } = render(<UserAvatar username="sora" src={photo} size={44} />);
    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    const url = new URL(image!.getAttribute("src")!);
    expect(url.origin + url.pathname).toBe(photo);
    expect(url.searchParams.get("tr")).toBe("w-88,h-88,c-at_max,f-auto,q-85");
    expect(image).toHaveProperty("alt", "");
  });

  it("leaves non-ImageKit URLs alone", () => {
    const { container } = render(<UserAvatar username="sora" src="/local.png" size={24} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/local.png");
  });

  it("falls back to the letter when the photo fails to load", () => {
    const { container } = render(<UserAvatar username="sora" src={photo} size={32} />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("s")).toBeTruthy();
  });
});
