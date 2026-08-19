import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

const AdminCtx = createContext<{ isAdmin: boolean; toggle: () => void }>({
  isAdmin: false,
  toggle: () => {},
});
const KEY = "geogrid:admin";

export function AdminProvider({ children }: { children: ReactNode }) {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    try {
      setIsAdmin(localStorage.getItem(KEY) === "1");
    } catch {}
  }, []);
  return (
    <AdminCtx.Provider
      value={{
        isAdmin,
        toggle: () =>
          setIsAdmin((v) => {
            const next = !v;
            try {
              localStorage.setItem(KEY, next ? "1" : "0");
            } catch {}
            return next;
          }),
      }}
    >
      {children}
    </AdminCtx.Provider>
  );
}

export const useAdmin = () => useContext(AdminCtx);
