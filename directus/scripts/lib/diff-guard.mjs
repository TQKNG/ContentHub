// Refuses any schema change that could lose data or reach beyond the content structure.

const REPOINTING = ["schema.on_delete", "schema.on_update", "schema.foreign_key_table", "schema.foreign_key_column"];

function problemsOf(entry, label) {
  const problems = [];
  for (const change of entry.diff ?? []) {
    const path = change.path ?? [];
    // A deletion of the whole item, or of its whole meta or schema block.
    if (change.kind === "D" && path.length <= 1) problems.push(`${label} would remove something`);
    if (change.kind === "E" && REPOINTING.includes(path.join("."))) problems.push(`${label} would change ${path[1]} from ${change.lhs} to ${change.rhs}`);
    if (change.kind === "E" && path[0] === "type") problems.push(`${label} would change type from ${change.lhs} to ${change.rhs}`);
    if (change.kind === "E" && path.join(".") === "schema.max_length" && Number(change.rhs) < Number(change.lhs)) {
      problems.push(`${label} would shorten the column from ${change.lhs} to ${change.rhs}`);
    }
  }
  return problems;
}

export function assertSafeDiff(diff, managed) {
  const problems = [];
  for (const entry of diff.collections ?? []) {
    const label = `collection ${entry.collection}`;
    if (!managed.collections.has(entry.collection)) problems.push(`${label} is outside the managed list`);
    problems.push(...problemsOf(entry, label));
  }
  for (const kind of ["fields", "relations"]) {
    for (const entry of diff[kind] ?? []) {
      const name = `${entry.collection}.${entry.field}`;
      const label = `${kind.slice(0, -1)} ${name}`;
      if (!managed.collections.has(entry.collection) && !managed.systemFields.has(name)) problems.push(`${label} is outside the managed list`);
      problems.push(...problemsOf(entry, label));
    }
  }
  for (const entry of diff.systemFields ?? []) {
    problems.push(`index on system field ${entry.collection}.${entry.field} is outside the managed list`);
  }
  if (problems.length > 0) throw new Error(`Refusing the schema change:\n- ${problems.join("\n- ")}`);
}
