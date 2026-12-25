import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { AnalyzerRole } from '../src/types/analyzer.ts';
import { loadState } from './store.ts';

export interface AuthContext {
  userId: string;
  email: string;
  name: string;
  role: AnalyzerRole;
  isAuthenticatedFirebase: boolean;
}

let firebaseProjectId: string | null = null;
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    if (cfg.projectId) {
      firebaseProjectId = cfg.projectId;
      if (getApps().length === 0) {
        initializeApp({ projectId: cfg.projectId });
      }
    }
  }
} catch (err) {
  console.warn('[analyzer-auth] Firebase Admin init skipped:', err);
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      analyzerAuth?: AuthContext;
    }
  }
}

export async function attachAnalyzerAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const state = loadState();

  if (authHeader && authHeader.startsWith('Bearer ') && firebaseProjectId) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const decoded = await getAuth().verifyIdToken(token);
        const email = (decoded.email || '').toLowerCase();
        const existing = state.users.find((u) => u.email.toLowerCase() === email);
        const role: AnalyzerRole = existing
          ? existing.role
          : email === 'hariharan2009118@gmail.com'
            ? 'admin'
            : 'student';

        req.analyzerAuth = {
          userId: decoded.uid,
          email: decoded.email || 'user@firebase',
          name: decoded.name || existing?.name || email || 'User',
          role,
          isAuthenticatedFirebase: true,
        };
        next();
        return;
      } catch {
        // Invalid bearer token falls back to read-only guest context so unauthorized callers never elevate privileges.
        req.analyzerAuth = {
          userId: 'invalid-token',
          email: '',
          name: 'Guest',
          role: 'student',
          isAuthenticatedFirebase: false,
        };
        next();
        return;
      }
    }
  }

  // Local offline workspace mode (single-device app usage without Firebase session).
  req.analyzerAuth = {
    userId: 'local-owner',
    email: 'local@device',
    name: 'Local Workspace Owner',
    role: 'admin',
    isAuthenticatedFirebase: false,
  };
  next();
}

export function requireRole(allowed: AnalyzerRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const role = req.analyzerAuth?.role ?? 'student';
    if (!allowed.includes(role)) {
      res.status(403).json({
        error: `Insufficient permissions. Requires one of: ${allowed.join(', ')}. Current role: ${role}.`,
      });
      return;
    }
    next();
  };
}
