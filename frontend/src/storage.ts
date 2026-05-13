import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'livelens_token';

export const setToken = (t: string) => SecureStore.setItemAsync(TOKEN_KEY, t);
export const getToken = () => SecureStore.getItemAsync(TOKEN_KEY);
export const clearToken = () => SecureStore.deleteItemAsync(TOKEN_KEY);
