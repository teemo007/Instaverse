import { Navigate, Outlet, useLocation } from "react-router-dom";

import { useAppSelector } from "../../app/hooks";
import type { AuthRouteState } from "../../features/auth/components/AuthForm.types";

const RequireAuth = () => {
  const user = useAppSelector((state) => state.auth.user);
  const { pathname, search } = useLocation();

  if (!user) {
    const state: AuthRouteState = { mode: "signIn", from: pathname + search };
    return <Navigate to="/authForm" replace state={state} />;
  }

  return <Outlet key={user._id} />;
};

export default RequireAuth;
