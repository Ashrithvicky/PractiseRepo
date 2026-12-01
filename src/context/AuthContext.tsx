import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Property } from '../types';
import { api, ApiError, setApiSessionToken } from '../services/api';

interface AuthContextType {
  user: User | null;
  token: string | null;
  properties: Property[];
  activeProperty: Property | null;
  loading: boolean;
  restoreError: boolean;
  retryRestore: () => void;
  signIn: (email: string, pass: string, expectedRole?: User['role']) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  switchProperty: (propId: number) => void;
  refreshProperties: () => Promise<void>;
  updateUser: (partial: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [activeProperty, setActiveProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [restoreError, setRestoreError] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  useEffect(() => {
    localStorage.removeItem('staydesk_token');
  }, []);

  useEffect(() => {
    if (expiresAt === null) return;
    const expire = () => {
      if (Date.now() >= expiresAt) clearSession();
    };
    const timer = window.setTimeout(expire, Math.max(0, expiresAt - Date.now()));
    window.addEventListener('focus', expire);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', expire);
    };
  }, [expiresAt]);

  useEffect(() => {
    if (!token) {
      setRestoreError(false);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setLoading(true);
    setRestoreError(false);
    api.getMe(controller.signal).then((data) => {
      if (!active) return;
      setUser(data.user);
      setProperties(data.properties || []);
      const savedPropId = localStorage.getItem('staydesk_active_prop');
      setActiveProperty(data.properties?.find((p) => String(p.id) === savedPropId) || data.properties?.[0] || null);
    }).catch((err: unknown) => {
      if (!active) return;
      console.error('Failed to restore session:', err);
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        clearSession();
      } else {
        setRestoreError(true);
      }
    }).finally(() => {
      window.clearTimeout(timeout);
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [token, restoreAttempt]);

  useEffect(() => {
    const retryWhenOnline = () => setRestoreAttempt((attempt) => attempt + 1);
    window.addEventListener('online', retryWhenOnline);
    return () => window.removeEventListener('online', retryWhenOnline);
  }, []);

  const signIn = async (email: string, pass: string, expectedRole?: User['role']) => {
    setLoading(true);
    try {
      const { token: newToken, expiresIn, user: newUser } = await api.signIn(email, pass);
      if (expectedRole && newUser.role !== expectedRole) {
        const roleName = newUser.role === 'superadmin' ? 'Super Admin' : newUser.role === 'owner' ? 'Owner' : 'Tenant';
        throw new Error('This account is registered as a ' + roleName + '. Please use the matching sign-in page.');
      }
      if (!Number.isSafeInteger(expiresIn) || expiresIn <= 0) throw new Error('The server did not provide a valid session lifetime.');
      setApiSessionToken(newToken);
      setExpiresAt(Date.now() + expiresIn * 1000);
      setToken(newToken);
      setUser(newUser);
    } finally {
      setLoading(false);
    }
  };

  const clearSession = () => {
    setApiSessionToken(null);
    setExpiresAt(null);
    localStorage.removeItem('staydesk_active_prop');
    setToken(null);
    setUser(null);
    setProperties([]);
    setActiveProperty(null);
    setRestoreError(false);
  };

  const logout = async () => {
    try {
      await api.signOut();
    } finally {
      clearSession();
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    await api.changePassword(currentPassword, newPassword);
    clearSession();
  };

  const switchProperty = (propId: number) => {
    const p = properties.find((item) => item.id === propId);
    if (p) {
      setActiveProperty(p);
      localStorage.setItem('staydesk_active_prop', String(p.id));
    }
  };

  const refreshProperties = async () => {
    try {
      const props = await api.getProperties();
      setProperties(props);
      if (activeProperty) {
        const updated = props.find((p) => p.id === activeProperty.id) || props[0] || null;
        setActiveProperty(updated);
      } else if (props.length > 0) {
        setActiveProperty(props[0]);
      }
    } catch (err) {
      console.error('Error refreshing properties:', err);
    }
  };

  const updateUser = (partial: Partial<User>) => {
    setUser((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        properties,
        activeProperty,
        loading,
        restoreError,
        retryRestore: () => setRestoreAttempt((attempt) => attempt + 1),
        signIn,
        logout,
        changePassword,
        switchProperty,
        refreshProperties,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
