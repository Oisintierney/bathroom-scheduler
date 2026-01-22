export type AuthPayload = {
  userId: string;
  householdId: string;
};

declare global {
  namespace Express {
    interface Request {
      auth?: AuthPayload;
    }
  }
}

export {};
