// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { message } from "antd";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { renderWithStore, signedInAuth, stubMatchMedia } from "../../../test/renderWithStore";
import { removeAvatarRequest, uploadAvatar } from "../avatarApi";
import { cropAvatar, loadImage } from "../cropImage";
import AvatarEditor from "./AvatarEditor";

const area = { x: 10, y: 20, width: 600, height: 600 };

// jsdom never loads images, so report a selection as soon as the cropper mounts.
vi.mock("react-easy-crop", async () => {
  const { useEffect } = await import("react");
  const FakeCropper = ({ onCropComplete }: { onCropComplete: (a: typeof area, p: typeof area) => void }) => {
    useEffect(() => onCropComplete(area, area), [onCropComplete]);
    return <div data-testid="cropper" />;
  };
  return { default: FakeCropper };
});
vi.mock("../avatarApi", () => ({ uploadAvatar: vi.fn(), removeAvatarRequest: vi.fn() }));
vi.mock("../cropImage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../cropImage")>()),
  cropAvatar: vi.fn(),
  loadImage: vi.fn(),
}));

const photo = "https://ik.imagekit.io/test/instaverse/avatars/me/new.webp";
const cropped = new Blob(["webp"], { type: "image/webp" });

beforeAll(() => {
  stubMatchMedia();
  URL.createObjectURL = vi.fn(() => "blob:picked");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const pick = (file = new File(["jpg"], "me.jpg", { type: "image/jpeg" })) => {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [file] } });
};

const renderEditor = (avatar?: string) => renderWithStore(
  <AvatarEditor username="Me" avatar={avatar} size={88} />,
  { auth: { ...signedInAuth, user: { ...signedInAuth.user!, avatar } } },
);

describe("AvatarEditor", () => {
  it("crops, uploads and puts the new photo on the session", async () => {
    vi.mocked(loadImage).mockResolvedValue({} as HTMLImageElement);
    vi.mocked(cropAvatar).mockResolvedValue(cropped);
    vi.mocked(uploadAvatar).mockResolvedValue({ ...signedInAuth.user!, avatar: photo });
    vi.spyOn(message, "success").mockImplementation(() => Promise.resolve(true) as never);
    const store = renderEditor();

    fireEvent.click(screen.getByRole("button", { name: "Add profile photo" }));
    pick();
    expect(await screen.findByText("Crop profile photo")).toBeTruthy();
    const zoom = screen.getByRole("slider", { name: "Zoom" });
    fireEvent.change(zoom, { target: { value: "2" } });
    expect(zoom).toHaveProperty("value", "2");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(store.getState().auth.user?.avatar).toBe(photo));
    expect(loadImage).toHaveBeenCalledWith("blob:picked");
    expect(cropAvatar).toHaveBeenCalledWith({}, area);
    expect(uploadAvatar).toHaveBeenCalledWith(cropped);
    expect(message.success).toHaveBeenCalledWith("Profile photo updated.");
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:picked"));
  });

  it("keeps the dialog open with the error when the upload fails", async () => {
    vi.mocked(loadImage).mockResolvedValue({} as HTMLImageElement);
    vi.mocked(cropAvatar).mockResolvedValue(cropped);
    vi.mocked(uploadAvatar).mockRejectedValue(new Error("Choose a JPEG, PNG or WebP avatar up to 1 MB."));
    const store = renderEditor();

    pick();
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByText("Choose a JPEG, PNG or WebP avatar up to 1 MB.")).toBeTruthy();
    expect(screen.getByText("Crop profile photo")).toBeTruthy();
    expect(store.getState().auth.user?.avatar).toBeUndefined();
  });

  it("rejects files that are not photos without opening the cropper", () => {
    const error = vi.spyOn(message, "error").mockImplementation(() => Promise.resolve(true) as never);
    renderEditor();
    pick(new File(["%PDF"], "doc.pdf", { type: "application/pdf" }));
    expect(error).toHaveBeenCalled();
    expect(screen.queryByText("Crop profile photo")).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("offers to replace or remove an existing photo", async () => {
    vi.mocked(removeAvatarRequest).mockResolvedValue({ ...signedInAuth.user! });
    vi.spyOn(message, "success").mockImplementation(() => Promise.resolve(true) as never);
    const store = renderEditor(photo);

    fireEvent.click(screen.getByRole("button", { name: "Change profile photo" }));
    expect(screen.getByRole("button", { name: "Upload photo" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove current photo" }));
    await waitFor(() => expect(store.getState().auth.user?.avatar).toBeUndefined());
    expect(removeAvatarRequest).toHaveBeenCalledTimes(1);
  });
});
