/** User roles (Этап 5); safe to import in client components. */
export const ROLES = ["OWNER", "TECHNOLOGIST", "DESIGNER"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Владелец",
  TECHNOLOGIST: "Технолог",
  DESIGNER: "Дизайнер",
};

/** Who may change catalogues, production settings, prices and calculation corrections. */
export const PRODUCTION_ROLES: readonly Role[] = ["OWNER", "TECHNOLOGIST"];

export const canEditProduction = (role: Role) => PRODUCTION_ROLES.includes(role);
