// Each gallery document has its own throwaway settings, comments and layout.
// Install before the bundle so interactive examples never touch the playground's preferences.
{
  const entries = new Map()
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      get length() { return entries.size },
      key: (index) => [...entries.keys()][index] ?? null,
      getItem: (key) => entries.get(String(key)) ?? null,
      setItem: (key, value) => { entries.set(String(key), String(value)) },
      removeItem: (key) => { entries.delete(String(key)) },
      clear: () => entries.clear(),
    },
  })
}
