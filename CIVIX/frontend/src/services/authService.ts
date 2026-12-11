export interface AuthUser {
  username: string;
  role: 'admin' | 'driver';
  name: string;
}

interface StoredAccount extends AuthUser {
  password: string;
}

const USER_KEY = 'civix_user';
const ACCOUNTS_KEY = 'civix_registered_users';

function getRegisteredAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export const authService = {
  async login(username: string, password: string): Promise<{ user: AuthUser }> {
    const u = username.trim().toLowerCase();
    const p = password.trim();

    if (u === 'admin' && p === 'admin123') {
      const user: AuthUser = { username: 'admin', role: 'admin', name: 'BBMP Flood Control Authority' };
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      return { user };
    }
    if ((u === 'driver1' || u === 'driver') && p === 'driver123') {
      const user: AuthUser = { username: 'driver1', role: 'driver', name: 'Emergency Response Driver #1' };
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      return { user };
    }

    const custom = getRegisteredAccounts().find(
      (acc) => acc.username.toLowerCase() === u && acc.password === p
    );
    if (custom) {
      const user: AuthUser = { username: custom.username, role: custom.role, name: custom.name };
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      return { user };
    }

    throw new Error('Invalid credentials. Please check your username and password, or register a new account.');
  },

  async register(
    name: string,
    username: string,
    password: string,
    role: 'admin' | 'driver'
  ): Promise<{ user: AuthUser }> {
    const cleanUser = username.trim().toLowerCase();
    if (cleanUser.length < 3) {
      throw new Error('Username must be at least 3 characters.');
    }
    if (password.trim().length < 4) {
      throw new Error('Password must be at least 4 characters.');
    }
    if (cleanUser === 'admin' || cleanUser === 'driver1' || cleanUser === 'driver') {
      throw new Error('That username is reserved. Please choose another username.');
    }

    const existing = getRegisteredAccounts();
    if (existing.some((a) => a.username.toLowerCase() === cleanUser)) {
      throw new Error('Username already exists. Please sign in or pick another username.');
    }

    const newAccount: StoredAccount = {
      name: name.trim() || cleanUser,
      username: cleanUser,
      password: password.trim(),
      role,
    };
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([...existing, newAccount]));

    const user: AuthUser = { username: newAccount.username, role: newAccount.role, name: newAccount.name };
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    return { user };
  },

  logout() {
    localStorage.removeItem(USER_KEY);
  },

  getStoredUser(): AuthUser | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
};
