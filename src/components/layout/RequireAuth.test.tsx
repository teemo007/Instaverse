// @vitest-environment jsdom
import { configureStore } from "@reduxjs/toolkit";
import { cleanup, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

import { authReducer, createInitialAuthState } from "../../features/auth/authSlice";
import RequireAuth from "./RequireAuth";

afterEach(cleanup);

const AuthProbe = () => {
  const { state } = useLocation();
  return <div>{JSON.stringify(state)}</div>;
};

it("sends signed-out visitors to sign in and remembers where they were going", () => {
  const store = configureStore({
    reducer: { auth: authReducer },
    preloadedState: { auth: { ...createInitialAuthState(), initialized: true } },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/friends?tab=search"]}>
        <Routes>
          <Route element={<RequireAuth />}>
            <Route path="/friends" element={<div>Friends</div>} />
          </Route>
          <Route path="/authForm" element={<AuthProbe />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  expect(screen.queryByText("Friends")).toBeNull();
  expect(screen.getByText('{"mode":"signIn","from":"/friends?tab=search"}')).toBeInTheDocument();
});
