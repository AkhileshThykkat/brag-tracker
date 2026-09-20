import type { NewUserInput, User, UserId, UserPatch } from "../core/types";

/** User persistence seam. Methods that address an existing user require userId. */
export interface UserStore {
  get(userId: UserId): Promise<User | null>;
  create(input: NewUserInput): Promise<User>;
  update(userId: UserId, patch: UserPatch): Promise<User | null>;
}
