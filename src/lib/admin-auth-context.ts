import { createContext, useContext } from 'react';

export interface AdminAccountUser {
  id: string;
  username: string;
  nickname: string;
  role: 'admin';
  status: 'active';
  avatarUrl?: string;
}

export interface AdminAuthValue {
  user: AdminAccountUser;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
}

export const AdminAuthContext = createContext<AdminAuthValue | null>(null);

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return context;
}
