import { Outlet, useLocation } from "react-router-dom";

import { useFriendsSync } from "../../features/friends/useFriendsSync";
import ComposerProvider from "../../features/stories/composer/ComposerProvider";
import AppBar from "./AppBar";
import styles from "./RootLayout.module.css";

const RootLayout = () => {
  const { pathname } = useLocation();
  useFriendsSync();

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
      <AppBar />
      <main className={styles.main}>
        <Outlet />
      </main>
    </ComposerProvider>
  );
};

export default RootLayout;
