export interface DepartmentHierarchyItem {
  id: string;
  name: string;
  code: string;
  parent_id: string | null;
  parent_name?: string | null;
  head_teacher_id?: string | null;
  head_teacher_name?: string | null;
  description?: string | null;
  is_active: boolean;
  teacher_count?: number;
  subject_count?: number;
  child_count?: number;
  created_at?: string;
}

export interface DepartmentTreeNode<T extends DepartmentHierarchyItem = DepartmentHierarchyItem> {
  department: T;
  children: DepartmentTreeNode<T>[];
  depth: number;
}

export function normalizeDepartmentCode(
  rawCode: string | null | undefined,
  fallbackName: string
): string {
  const cleanedExplicit = (rawCode ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '');

  if (cleanedExplicit.length > 0) {
    return cleanedExplicit.slice(0, 16);
  }

  const words = fallbackName
    .trim()
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) {
    return 'DEPT';
  }
  if (words.length === 1) {
    return words[0].slice(0, 4).toUpperCase();
  }
  return words
    .slice(0, 4)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

export function wouldCreateDepartmentCycle(
  departmentId: string,
  candidateParentId: string | null | undefined,
  parentById: Map<string, string | null>
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === departmentId) return true;

  const visited = new Set<string>([departmentId]);
  let cursor: string | null | undefined = candidateParentId;

  while (cursor) {
    if (visited.has(cursor)) {
      return true;
    }
    visited.add(cursor);
    cursor = parentById.get(cursor) ?? null;
  }

  return false;
}

export function buildDepartmentTree<T extends DepartmentHierarchyItem>(
  items: T[]
): DepartmentTreeNode<T>[] {
  const byId = new Map<string, T>();
  items.forEach((item) => byId.set(item.id, item));

  const childrenMap = new Map<string | null, T[]>();
  for (const item of items) {
    const validParent =
      item.parent_id && item.parent_id !== item.id && byId.has(item.parent_id)
        ? item.parent_id
        : null;
    const list = childrenMap.get(validParent) ?? [];
    list.push(item);
    childrenMap.set(validParent, list);
  }

  const sortByName = (a: T, b: T) => a.name.localeCompare(b.name);
  const visited = new Set<string>();

  const buildBranch = (parentId: string | null, depth: number): DepartmentTreeNode<T>[] => {
    const nodes = [...(childrenMap.get(parentId) ?? [])].sort(sortByName);
    const result: DepartmentTreeNode<T>[] = [];
    for (const dept of nodes) {
      if (visited.has(dept.id)) continue;
      visited.add(dept.id);
      result.push({
        department: dept,
        children: buildBranch(dept.id, depth + 1),
        depth,
      });
    }
    return result;
  };

  const roots = buildBranch(null, 0);

  // Rescue any cyclic orphan nodes defensively so nothing is silently hidden
  const remaining = items.filter((item) => !visited.has(item.id)).sort(sortByName);
  for (const dept of remaining) {
    visited.add(dept.id);
    roots.push({
      department: dept,
      children: buildBranch(dept.id, 1),
      depth: 0,
    });
  }

  return roots;
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function departmentsToCsv(departments: DepartmentHierarchyItem[]): string {
  const headers = [
    'Code',
    'Name',
    'Parent Faculty',
    'Head of Department',
    'Active Teachers',
    'Subjects',
    'Sub-departments',
    'Status',
    'Description',
  ];

  const rows = departments.map((d) => [
    csvCell(d.code),
    csvCell(d.name),
    csvCell(d.parent_name || 'Top-level Faculty'),
    csvCell(d.head_teacher_name || 'Unassigned'),
    csvCell(d.teacher_count ?? 0),
    csvCell(d.subject_count ?? 0),
    csvCell(d.child_count ?? 0),
    csvCell(d.is_active ? 'Active' : 'Inactive'),
    csvCell(d.description || ''),
  ]);

  return [headers.map(csvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}
