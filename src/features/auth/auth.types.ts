export interface AuthUser {
  _id: string;
  username: string;
  email: string;
  avatar?: string;
  id?: string;
}

export interface AuthSession {
  user: AuthUser;
  csrfToken: string;
}

export type SignUpResult = AuthSession | { verificationRequired: true };

export const requiresEmailVerification = (result: SignUpResult): result is { verificationRequired: true } =>
  "verificationRequired" in result && result.verificationRequired === true;

export interface SignInValues {
  email: string;
  password: string;
}

export interface SignUpValues extends SignInValues {
  username: string;
  confirmPassword: string;
}

export interface GoogleLinkValues {
  credential: string;
  password: string;
}
