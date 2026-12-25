import { createContext, useContext } from 'react';

/** What this copy of the app can do: { demo, paidAi }. Set once in App. */
export const AppInfo = createContext({ demo: false, paidAi: false });
export const useAppInfo = () => useContext(AppInfo);
