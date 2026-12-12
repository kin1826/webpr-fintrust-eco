const values = new Map<string, unknown>();
let generation = 0;

export const pageSnapshots = {
  generation: () => generation,
  read: <T>(key: string) => values.get(key) as T | undefined,
  write(key: string, value: unknown) {
    values.delete(key);
    if (value != null) values.set(key, value);
    if (values.size > 150) values.delete(values.keys().next().value!);
  },
  clear() {
    generation += 1;
    values.clear();
  },
};
