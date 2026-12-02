import {
  allDepartments, allUsers, listAssignments, listMemberships, listRoles, type Assignment, type Membership,
} from '../api/manage'
import type { AdminDepartment, AdminUser } from '../api/admin'
import { ROLE_NAME } from '../ui/labels'

export interface Person { user: AdminUser; memberships: Membership[]; assignments: Assignment[] }
export interface Directory {
  departments: AdminDepartment[]
  people: Person[]
  /** Role names a person holds in a department, or platform-wide when the department is null. */
  rolesIn: (person: Person, departmentId: string | null) => string[]
}

/**
 * Who belongs where. The server has no "members of a department" list, so each person's memberships and
 * roles are read one by one; this covers the first 100 users, which is the server's page size.
 */
export async function loadDirectory(): Promise<Directory> {
  const [users, departments, roles] = await Promise.all([allUsers(), allDepartments(), listRoles()])
  const people = await Promise.all(users.map(async (user) => {
    const [memberships, assignments] = await Promise.all([listMemberships(user.id), listAssignments(user.id)])
    const live = (id: string) => departments.some((d) => d.id === id && d.status !== 'archived')
    return { user, memberships: memberships.filter((m) => m.status === 'active' && live(m.department_id)), assignments }
  }))
  const roleName = (id: string) => {
    const name = roles.find((r) => r.id === id)?.name ?? id
    return ROLE_NAME[name] ?? name
  }
  return {
    departments,
    people,
    rolesIn: (person, departmentId) =>
      person.assignments.filter((a) => a.department_id === departmentId).map((a) => roleName(a.role_id)),
  }
}

export const members = (directory: Directory, departmentId: string) =>
  directory.people.filter((p) => p.memberships.some((m) => m.department_id === departmentId))
