// Operators also use the storefront. Select the language by route, not account role.
export function isAdminPage() {
  const { location } = globalThis as { location?: { hash: string; pathname: string } }
  return !!location && /^[#/]ops(?:[/?]|$)/.test(location.hash || location.pathname)
}

export function ui(english: string, chinese: string) {
  return isAdminPage() ? chinese : english
}
