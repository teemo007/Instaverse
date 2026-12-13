export type ShareOutcome = "shared" | "copied" | "cancelled" | "failed";

export const postPath = (storyId: string): string =>
  `/p/${encodeURIComponent(storyId)}`;

export const postUrl = (storyId: string): string =>
  new URL(postPath(storyId), window.location.origin).href;

export const copyLink = async (url: string): Promise<ShareOutcome> => {
  try {
    if (!navigator.clipboard) return "failed";
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "failed";
  }
};

// Opens the system share sheet where the browser has one (phones, Safari),
// otherwise copies the link.
export const sharePost = async (
  storyId: string,
  username: string,
): Promise<ShareOutcome> => {
  const url = postUrl(storyId);
  const data: ShareData = { title: `Post by ${username} on Kapsule`, url };
  if (typeof navigator.share === "function" && (navigator.canShare?.(data) ?? true)) {
    try {
      await navigator.share(data);
      return "shared";
    } catch (error) {
      // The person closed the share sheet.
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
      // Blocked, for example by a permissions policy: copy instead.
    }
  }
  return copyLink(url);
};
