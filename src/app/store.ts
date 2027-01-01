import { configureStore } from "@reduxjs/toolkit";

import {
  registerCsrfTokenGetter,
  registerUnauthorizedHandler,
} from "../api/client";
import { authReducer, sessionExpired } from "../features/auth/authSlice";
import { chatMiddleware } from "../features/chat/chatMiddleware";
import { chatReducer } from "../features/chat/chatSlice";
import { commentsReducer } from "../features/comments/commentsSlice";
import { friendsReducer } from "../features/friends/friendsSlice";
import { notificationsReducer } from "../features/notifications/notificationsSlice";
import { storiesReducer } from "../features/stories/storiesSlice";

export const store = configureStore({
  middleware: getDefault => getDefault().concat(chatMiddleware),
  reducer: {
    auth: authReducer,
    stories: storiesReducer,
    comments: commentsReducer,
    friends: friendsReducer,
    chat: chatReducer,
    notifications: notificationsReducer,
  },
});

registerCsrfTokenGetter(() => store.getState().auth.csrfToken);
registerUnauthorizedHandler(() => {
  store.dispatch(sessionExpired());
});

export type AppStore = typeof store;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
