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

function getLocalAccounts(): StoredAccount[] {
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

    // 1. Check PostgreSQL database (via Vite middleware)
    try {
      const res = await fetch('/api/local-auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: u, password: p }),
      });
      if (res.ok) {
        const data = await res.json();
        localStorage.setItem(USER_KEY, JSON.stringify(data.user));
        return { user: data.user };
      }
      if (res.status === 401) {
        // Also check localStorage fallback before rejecting
        const localMatch = getLocalAccounts().find(
          (acc) => acc.username.toLowerCase() === u && acc.password === p
        );
        if (localMatch) {
          const user: AuthUser = { username: localMatch.username, role: localMatch.role, name: localMatch.name };
          localStorage.setItem(USER_KEY, JSON.stringify(user));
          return { user };
        }
        throw new Error('Invalid username or password. Please register if you are a new user.');
      }
    } catch (err: any) {
      if (err?.message?.includes('Invalid username or password')) {
        throw err;
      }
    }

    // 2. Fallback to built-in / localStorage accounts if DB middleware unavailable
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

    const custom = getLocalAccounts().find(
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
    const cleanPass = password.trim();
    if (cleanUser.length < 3) {
      throw new Error('Username must be at least 3 characters.');
    }
    if (cleanPass.length < 4) {
      throw new Error('Password must be at least 4 characters.');
    }

    // 1. Save permanently in PostgreSQL civix_db.users
    const res = await fetch('/api/local-auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim() || cleanUser, username: cleanUser, password: cleanPass, role }),
    });

    if (res.status === 409) {
      throw new Error('Username already exists. Please sign in.');
    }

    // 2. Also cache in localStorage
    const existing = getLocalAccounts();
    if (!existing.some((a) => a.username.toLowerCase() === cleanUser)) {
      const newAcc: StoredAccount = {
        name: name.trim() || cleanUser,
        username: cleanUser,
        password: cleanPass,
        role,
      };
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([...existing, newAcc]));
    }

    if (res.ok) {
      const data = await res.json();
      localStorage.setItem(USER_KEY, JSON.stringify(data.user));
      return { user: data.user };
    }

    const user: AuthUser = { username: cleanUser, role, name: name.trim() || cleanUser };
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
