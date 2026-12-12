import { Outlet, useLocation } from "react-router-dom";

import { useChatSync } from "../../features/chat/useChatSync";
import { useFriendsSync } from "../../features/friends/useFriendsSync";
import ComposerProvider from "../../features/stories/composer/ComposerProvider";
import AppBar from "./AppBar";
import styles from "./RootLayout.module.css";

const RootLayout = () => {
  const { pathname } = useLocation();
  useFriendsSync();
  useChatSync();

  const onMessages = pathname === "/messages" || pathname.startsWith("/messages/");
  // Phones give an open conversation the whole screen below the top bar.
  const inThread = pathname.length > "/messages/".length && pathname.startsWith("/messages/");

  if ([
    "/authForm",
    "/check-inbox",
    "/verify-email",
    "/forgot-password",
    "/reset-password",
  ].includes(pathname)) {
    return (
      <main className={styles.bare}>
        <Outlet />
      </main>
    );
  }

  return (
    <ComposerProvider>
      <AppBar hideMobileTabbar={inThread} />
      <main
        className={[styles.main, onMessages && styles.chat, inThread && styles.chatThread]
          .filter(Boolean)
          .join(" ")}
      >
        <Outlet />
      </main>
    </ComposerProvider>
  );
};

export default RootLayout;
