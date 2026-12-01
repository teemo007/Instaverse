import { createBrowserRouter } from "react-router-dom";

import ErrorPage from "../components/layout/ErrorPage";
import RootLayout from "../components/layout/RootLayout";
import AuthForm from "../features/auth/components/AuthForm";
import { CheckInbox, VerifyEmail } from "../features/auth/components/EmailVerification";
import PasswordRecovery from "../features/auth/components/PasswordRecovery";
import Home from "../features/stories/components/Home";

export const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <ErrorPage />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/authForm", element: <AuthForm /> },
      { path: "/check-inbox", element: <CheckInbox /> },
      { path: "/verify-email", element: <VerifyEmail /> },
      { path: "/forgot-password", element: <PasswordRecovery key="forgot" mode="forgot" /> },
      { path: "/reset-password", element: <PasswordRecovery key="reset" mode="reset" /> },
    ],
  },
]);
