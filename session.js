// Sign-in through Bunsen. The SDK handles Keycloak, tokens and refresh; this app never sees a token.

export const APP_NAME = 'rack-planner'; // also the Keycloak client ID

/** Starts the SDK once. Resolves to { sub, email, name } or null when signed out. */
export function startSession() {
  return bunsen.init({ app: APP_NAME });
}

export const signIn = () => bunsen.auth.login();
export const signOut = () => bunsen.auth.logout();
export const currentUser = () => bunsen.auth.user();
