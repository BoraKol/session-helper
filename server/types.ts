export interface ServerUserRecord {
  id: string;
  email: string;
  displayName: string;
  passwordSalt: string;
  passwordHash: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface PublicUserDto {
  id: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  isDemo: false;
  createdAt: string;
}

export interface SessionTokenPayload {
  sub: string;
  email: string;
  name: string;
  iat: number;
  exp: number;
}

export interface WorkspacePayloadDto {
  version?: number;
  ownerId: string;
  updatedAt: string;
  pointers: {
    activeClinicId: string;
    activeSessionId: string;
  };
  clinics: Array<Record<string, unknown>>;
  sessions: Array<
    Record<string, unknown> & {
      localClientName?: string;
      messages?: unknown[];
    }
  >;
  bookings: Array<
    Record<string, unknown> & {
      localClientName?: string;
      localClientPhone?: string;
      localClientEmail?: string;
    }
  >;
  smsReminders: Array<
    Record<string, unknown> & {
      localClientName?: string;
    }
  >;
  auditLogs: Array<Record<string, unknown>>;
}
