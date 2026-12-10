export function shouldUsePublicHomeChrome(pathname: string | null, isAuthenticated: boolean): boolean {
  return pathname === '/' && !isAuthenticated;
}
