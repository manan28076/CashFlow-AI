import { useContext } from "react";
import { AuditContext } from "../contexts/audit-context";

export const useAudit = () => {
  const context = useContext(AuditContext);
  if (!context) {
    throw new Error("useAudit must be used within an AuditProvider");
  }
  return context;
};
