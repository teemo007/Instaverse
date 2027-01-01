import { createBrowserRouter } from "react-router-dom";

import ErrorPage from "../components/layout/ErrorPage";
import RequireAuth from "../components/layout/RequireAuth";
import RootLayout from "../components/layout/RootLayout";
import AuthForm from "../features/auth/components/AuthForm";
import { CheckInbox, VerifyEmail } from "../features/auth/components/EmailVerification";
import PasswordRecovery from "../features/auth/components/PasswordRecovery";
import Conversation from "../features/chat/components/Conversation";
import MessagesLayout, { NoConversation } from "../features/chat/components/MessagesLayout";
import Friends from "../features/friends/components/Friends";
import Profile from "../features/friends/components/Profile";
import Home from "../features/stories/components/Home";
import PostPage from "../features/stories/components/PostPage";

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <ErrorPage />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/p/:storyId", element: <PostPage /> },
      { path: "/authForm", element: <AuthForm /> },
      { path: "/check-inbox", element: <CheckInbox /> },
      { path: "/verify-email", element: <VerifyEmail /> },
      { path: "/forgot-password", element: <PasswordRecovery key="forgot" mode="forgot" /> },
      { path: "/reset-password", element: <PasswordRecovery key="reset" mode="reset" /> },
      {
        element: <RequireAuth />,
        children: [
          { path: "/users/:userId", element: <Profile /> },
          { path: "/u/:userId", element: <Profile /> },
          {
            path: "/notifications",
            lazy: async () => ({ Component: (await import("../features/notifications/Notifications")).default }),
          },
          { path: "/friends", element: <Friends /> },
          {
            path: "/messages",
            element: <MessagesLayout />,
            children: [
              { index: true, element: <NoConversation /> },
              { path: ":conversationId", element: <Conversation /> },
            ],
          },
        ],
      },
    ],
  },
]);
