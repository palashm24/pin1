const TOKEN_KEY = 'livelens_token';

export const setToken = async (t: string) => {
  try { window.localStorage.setItem(TOKEN_KEY, t); } catch {}
};
export const getToken = async (): Promise<string | null> => {
  try { return window.localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export const clearToken = async () => {
  try { window.localStorage.removeItem(TOKEN_KEY); } catch {}
};
