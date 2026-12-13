import { configureStore, type Middleware } from "@reduxjs/toolkit";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";

import { authReducer, type AuthState } from "../features/auth/authSlice";
import { chatMiddleware } from "../features/chat/chatMiddleware";
import { chatReducer, type ChatState } from "../features/chat/chatSlice";
import { friendsReducer, type FriendsState } from "../features/friends/friendsSlice";

export const signedInAuth: AuthState = {
  user: { _id: "me", username: "Me", email: "me@example.com" },
  csrfToken: "csrf",
  status: "succeeded",
  initialized: true,
  error: null,
};

export const loadedFriends = (overrides: Partial<FriendsState> = {}): FriendsState => ({
  friends: [],
  incoming: [],
  outgoing: [],
  status: "succeeded",
  error: null,
  latestRequestId: null,
  ...overrides,
});

// Ant Design's responsive components query matchMedia, which jsdom lacks.
export const stubMatchMedia = () =>
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });

export const renderWithStore = (
  ui: ReactElement,
  {
    friends = loadedFriends(),
    chat = chatReducer(undefined, { type: "test/init" }),
    path = "/",
    auth = signedInAuth,
  }: { friends?: FriendsState; chat?: ChatState; path?: string; auth?: AuthState } = {},
) => {
  const store = configureStore({
    reducer: { auth: authReducer, friends: friendsReducer, chat: chatReducer },
    // The chat middleware is typed against the app's full state.
    middleware: (getDefault) => getDefault().concat(chatMiddleware as Middleware),
    preloadedState: { auth, friends, chat },
  });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </Provider>,
  );
  return store;
};
