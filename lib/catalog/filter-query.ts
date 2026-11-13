// Update only the control that changed; never rebuild from a disabled or stale form.
export function updateFilterQuery(current: string, name: string, value: string, checked?: boolean) {
  const params = new URLSearchParams(current);
  if (typeof checked === "boolean") {
    const values = params.getAll(name).filter((item) => item !== value);
    params.delete(name);
    for (const item of values) params.append(name, item);
    if (checked && value) params.append(name, value);
  } else {
    params.delete(name);
    if (value.trim()) params.set(name, value.trim());
  }
  params.delete("page");
  return params.toString();
}
