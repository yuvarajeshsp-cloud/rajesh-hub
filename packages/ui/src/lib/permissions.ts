// Role and screen permissions (from Embroidery-Shop-Manager lib/permissions).
// Each app passes its own roles and screens once:
//
//   export const permissions = definePermissions({
//     fullAccess: ["admin"],
//     roles: { owner: ["dashboard", "reports"], staff: ["billing"] },
//     everyone: ["help"],
//     disabled: FEATURES.whatsapp ? [] : ["whatsapp"],
//   })
//
//   permissions.can("staff", "reports")                  // false
//   permissions.can("staff", "purchases", { purchases: true }) // true: an extra screen switched on for one person
//   permissions.allowed("owner")                         // Set of screens to show; anything else is hidden, not greyed
//
// The same rules must also be enforced on the server (RLS); this only decides what the UI shows.

export interface PermissionsConfig<Role extends string, Screen extends string> {
  /** Roles that may open every screen in `allScreens` (still minus `disabled`). */
  fullAccess?: readonly Role[]
  /** Screens each other role may open. */
  roles: Partial<Record<Role, readonly Screen[]>>
  /** Screens every signed-in role may open (help, profile…). */
  everyone?: readonly Screen[]
  /** Screens switched off for everyone, e.g. by a feature flag. */
  disabled?: readonly Screen[]
  /** Every screen in the app; needed so full-access roles get a complete list. */
  allScreens: readonly Screen[]
}

/** Per-person extra screens, e.g. `{ purchases: true }`, switched on by an owner beyond the role's defaults. */
export type ScreenGrants<Screen extends string> = Partial<Record<Screen, boolean>>

export function definePermissions<Role extends string, Screen extends string>(config: PermissionsConfig<Role, Screen>) {
  const disabled = new Set<Screen>(config.disabled ?? [])
  const everyone = new Set<Screen>(config.everyone ?? [])
  const full = new Set<Role>(config.fullAccess ?? [])

  function allowed(role: Role | null | undefined, grants?: ScreenGrants<Screen> | null): Set<Screen> {
    const result = new Set<Screen>()
    if (!role) return result
    const base = full.has(role) ? config.allScreens : (config.roles[role] ?? [])
    for (const screen of base) result.add(screen)
    for (const screen of everyone) result.add(screen)
    if (grants) {
      for (const [screen, on] of Object.entries(grants) as [Screen, boolean | undefined][]) {
        if (on) result.add(screen)
      }
    }
    for (const screen of disabled) result.delete(screen)
    return result
  }

  function can(role: Role | null | undefined, screen: Screen, grants?: ScreenGrants<Screen> | null): boolean {
    return allowed(role, grants).has(screen)
  }

  return { allowed, can }
}
