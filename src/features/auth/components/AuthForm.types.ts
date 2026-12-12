export interface AuthFormFields {
  username?: string;
  email: string;
  password: string;
  confirmPassword?: string;
}

export interface AuthRouteState {
  mode?: "signIn" | "signUp";
  // Same-origin path to return to after signing in, set by RequireAuth.
  from?: string;
}

export interface GoogleLinkFields {
  password: string;
}
