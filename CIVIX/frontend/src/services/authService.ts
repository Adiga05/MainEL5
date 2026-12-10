export interface AuthUser {
  username: string;
  role: 'admin' | 'driver';
  name: string;
}

const USER_KEY = 'civix_user';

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
    throw new Error('Invalid credentials. Use admin/admin123 for Authority or driver1/driver123 for Driver.');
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
