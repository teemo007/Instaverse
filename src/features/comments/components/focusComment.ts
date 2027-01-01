export function focusComment(node: HTMLLIElement | null) {
  node?.scrollIntoView?.({ block: "center" });
}
